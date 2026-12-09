import { hashRequest } from "../../../../../lib/idempotency.js";
import { Prisma } from "@prisma/client";
import prisma, { advisoryLockPrisma } from "../../../../../config/prisma.js";
import { ConflictError, ForbiddenError } from "../../../../../lib/errors.js";
import { hasKey } from "../../../../../lib/utils/has-key.js";
import { RequestPurchaseOrderSchema, ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import type {
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateApproveDTO,
  RequestPurchaseRmCandidateBulkApproveDTO,
  ResponsePurchaseRmCandidateBulkApproveDTO,
  PurchaseRmCandidateBulkApproveCodeEnumDTO,
  RequestPurchaseRmCandidateCorrectionDeleteDTO,
  RequestPurchaseRmCandidateCorrectionDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
  ResponsePurchaseRmCandidateBucketDTO,
  ResponsePurchaseRmCandidateCorrectionDeleteDTO,
  ResponsePurchaseRmCandidateCorrectionDTO,
  ResponsePurchaseRmCandidateWorkOrderDTO,
} from "./candidates.schema.js";
import { loadProdevProjectionLabels, workOrderSourceOf } from "../../internal/prodev-projection.shared.js";
import { ResponsePurchaseRmCandidateBucketSchema, ResponsePurchaseRmCandidateBulkApproveSchema, ResponsePurchaseRmCandidateWorkOrderSchema } from "./candidates.schema.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../../lib/locks.js";
import * as poService from "../po.service.js";
import { assertPurchaseOrderPermission, purchaseOrderCategoriesForAction, supplierCategoryFilter, workOrderMonthKey } from "../../internal/purchase-order.shared.js";
import { addToPoDefaultDate } from "@erp/shared/purchase/po/po-date-rule";
import { findDraftRequest, lockDraftRequestKey, mapDraftLockTimeout, storeDraftRequest, type DraftRequestKey } from "../../internal/draft-request.shared.js";
import { approveWorkOrderWithClient, deleteCorrectionWithClient, findApprovalRateSnapshot, lockFinalizedWorkOrderPeriods, mapWorkOrder, saveCorrectionWithClient, workOrderPeriodKey } from "../../../forecast/rm/internal/rm-work-order.shared.js";

import { findApproverSnapshot } from "../../../forecast/internal/sign-off/sign-off.shared.js";
import { lockUnitsOfRmPeriod, lockUnitsOfWorkOrderId } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { findLegacyWorkOrderIds, loadStages, lockUnits, stageOf, unitKeyOf, unitsOfWorkOrders } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import { MAX_CANDIDATES } from "./candidates.open-work-orders.shared.js";
import { findVisibleOpenWorkOrders } from "./candidates.units.shared.js";
import type { RequestUser } from "../../../../../types/index.js";
import { findMergeDrafts, listSuppliersForRmWithClient } from "../suppliers/suppliers.service.js";
import type { ResponsePurchaseRmSupplierCompareDTO } from "../suppliers/suppliers.schema.js";


type SnapshotRow = { usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null; fetched_at: Date };
// Mirrors VALID_SNAPSHOT_WHERE (rm-work-order.shared.ts) for rows locked before the predicate existed.
const isValidSnapshot = (s: SnapshotRow): s is SnapshotRow & { jpy_sell: Prisma.Decimal } =>
  s.jpy_sell !== null && s.usd_sell.gt(0) && s.cny_sell.gt(0) && s.eur_sell.gt(0) && s.jpy_sell.gt(0);
const DRAFT_LOCK_NAMESPACE = "purchase:po:candidate-draft";
const forbiddenMessage = "Anda tidak memiliki akses ke Kebutuhan dari WO ini";

type CandidateCategory = "FRAGRANCE" | "LOCAL" | "IMPORT";

const assertCategoryPermission = (
  category: CandidateCategory,
  action: "read" | "write" | "candidate-approve" | "candidate-correction",
  actor: RequestUser,
): void => assertPurchaseOrderPermission(actor, {
  is_fragrance: category === "FRAGRANCE",
  source: category === "IMPORT" ? "IMPORT" : "LOCAL",
}, action);

const supplierWhereFor = (category: CandidateCategory): { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" } => supplierCategoryFilter(category);

export const listCandidates = async (
  category: CandidateCategory,
  query: QueryPurchaseRmCandidateDTO,
  actor: RequestUser,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
  assertCategoryPermission(category, "read", actor);
  return listCandidatesForSupplierWhere(query, supplierWhereFor(category), actor);
};

export const listSuppliers = async (
  category: CandidateCategory,
  rmSlug: string,
  actor: RequestUser,
): Promise<ResponsePurchaseRmSupplierCompareDTO> => {
  assertCategoryPermission(category, "read", actor);
  return prisma.$transaction(async (tx) => {
    const supplierWhere = supplierWhereFor(category);
    await assertCandidateScope(tx, rmSlug, supplierWhere);
    return listSuppliersForRmWithClient(tx, rmSlug, supplierWhere);
  });
};

// Scope of an Add To PO key: the operation, the actor, and the category route it was sent to.
const draftRequestScope = (category: CandidateCategory, actor: RequestUser): string =>
  `candidate-draft:${category}:${actor.id}`.slice(0, 64);
const hashDraftRequest = (rmSlug: string, body: RequestPurchaseRmCandidateDraftActionDTO): string => {
  const { idempotency_key: _key, ...payload } = body;
  return hashRequest({ rm_slug: rmSlug, ...payload });
};

export const addToDraft = async (
  category: CandidateCategory,
  rmSlug: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<{ data: ResponsePurchaseOrderDTO; replayed: boolean }> => {
  assertCategoryPermission(category, "write", actor);
  const supplierWhere = supplierWhereFor(category);
  const key = { scope: draftRequestScope(category, actor), key: body.idempotency_key, hash: hashDraftRequest(rmSlug, body) };
  // The key lock comes first and serializes every request with this key, whatever its supplier (Codex r2 A-F2);
  // the supplier lock then serializes draft writes of one supplier. The order is fixed, so no cycle.
  return withSupplierDraftLock(body.supplier_slug, key, async () => {
    const replay = await findDraftRequest(prisma, key);
    if (replay) {
      // detailForWrite skips the PO read check: prove the draft is still in this route's category (Codex r2 A-F1).
      if (!matchesSupplierWhere(replay.supplier, supplierWhere)) throw new ForbiddenError(forbiddenMessage);
      return { data: ResponsePurchaseOrderSchema.parse(await poService.detailForWrite(replay.slug, actor)), replayed: true };
    }
    // Scope must be proven before detailForWrite, which skips the PO read-permission check.
    await prisma.$transaction((tx) => assertCandidateSupplierScope(
      tx, rmSlug, body.supplier_slug, supplierWhere,
      body.work_order_id, body.expected_work_order_version, body.month, body.year,
    ));
    return { data: await addCandidateToDraft(rmSlug, body, actorEmail, actor, supplierWhere, key), replayed: false };
  });
};

const matchesSupplierWhere = (
  supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" },
  where: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
): boolean => supplier.is_fragrance === where.is_fragrance && (where.source === undefined || supplier.source === where.source);

export const approveWorkOrder = async (
  category: CandidateCategory,
  rmSlug: string,
  body: RequestPurchaseRmCandidateApproveDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateWorkOrderDTO> => {
  assertCategoryPermission(category, "candidate-approve", actor);
  return prisma.$transaction(async (tx) => {
    // Bucket scope and the approval share one transaction so the RM cannot
    // move buckets between the check and the write.
    // The unit lock comes before the RM row lock (flow.md → Concurrency).
    const locked = await lockUnitsOfWorkOrderId(tx, body.work_order_id);
    const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhereFor(category), "UPDATE");
    const approved = await approveWorkOrderWithClient(tx, { id: rmId }, body, actorEmail, locked);
    return ResponsePurchaseRmCandidateWorkOrderSchema.parse(approved);
  });
};

const BULK_APPROVE_MESSAGES: Record<PurchaseRmCandidateBulkApproveCodeEnumDTO, string> = {
  NOT_FOUND: "Work Order tidak ditemukan",
  RM_PERIOD_FINALIZED: "Periode sudah di-finalize, reopen dulu",
  STALE_RM_WORK_ORDER: "Work Order berubah. Muat ulang sebelum approve",
  NOT_DRAFT: "Work Order harus DRAFT untuk di-approve",
  RECOMMENDATION_NOT_SUBMITTED: "Rekomendasi belum diajukan pembuat",
  SELF_APPROVAL: "Work Order Prodev tidak boleh disetujui oleh pembuat atau pengubah terakhirnya",
};
type LockedWorkOrderRow = {
  id: number; rm_id: string; month: number; year: number; version: number; quantity: Prisma.Decimal; status: "DRAFT" | "APPROVED";
  prodev_projection_id: string | null; created_by: string | null; updated_by: string | null;
};
type ApprovedWorkOrderRow = LockedWorkOrderRow & { approved_by: string | null; approved_at: Date | null };

/**
 * Bulk WO approval (BR2, flow.md → Bulk WO approval): one transaction, set-based, the single-row
 * lock order (RM, period, WO). A failed row is not written and does not stop the others.
 */
export const approveWorkOrdersBulk = async (
  category: CandidateCategory,
  body: RequestPurchaseRmCandidateBulkApproveDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateBulkApproveDTO> => {
  assertCategoryPermission(category, "candidate-approve", actor);
  const bucket = supplierSqlFor(supplierWhereFor(category));
  const ids = body.rows.map((row) => row.work_order_id);
  return prisma.$transaction(async (tx) => {
    // 0. BR18: the candidate category cannot change before commit; shared, so bulk calls run together.
    await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    // 1. Every sent id → its RM and period (plain read).
    // Old rows only (BR21, N4): an item Work Order (S3b) is not a candidate until S4.
    const found = (await tx.rMWorkOrder.findMany({ where: { id: { in: ids }, item_id: null }, select: { id: true, rm_id: true, month: true, year: true, source: true, prodev_projection_id: true } })).filter(hasKey("rm_id"));
    // Unit locks SHARED (ascending key) before the RM row locks (flow.md → Concurrency).
    const lockedUnits = await unitsOfWorkOrders(tx, found);
    await lockUnits(tx, lockedUnits, "SHARED");
    const lockedUnitKey = new Map(found.map((row, index) => [row.id, lockedUnits[index] ? unitKeyOf(lockedUnits[index]!) : null]));
    const rmIds = [...new Set(found.map((row) => row.rm_id))].sort();
    // 2. RM rows FOR UPDATE in id order, as the single-row path.
    const rms = rmIds.length === 0 ? [] : await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>(Prisma.sql`
      SELECT id, deleted_at FROM "raw_materials" WHERE id IN (${Prisma.join(rmIds)}) ORDER BY id FOR UPDATE
    `);
    // 3. RMs whose active preferred supplier is exactly one supplier of the route category.
    const inScope = rmIds.length === 0 ? [] : await tx.$queryRaw<Array<{ rm_id: string }>>(Prisma.sql`
      SELECT sm.raw_material_id AS rm_id FROM "supplier_materials" sm JOIN "suppliers" s ON s.id = sm.supplier_id
      WHERE sm.raw_material_id IN (${Prisma.join(rmIds)}) AND sm.is_preferred = true AND s.deleted_at IS NULL
      GROUP BY sm.raw_material_id
      HAVING COUNT(*) = 1 AND bool_and(s.is_fragrance = ${bucket.isFragrance}
        ${bucket.source === null ? Prisma.empty : Prisma.sql`AND s.source = ${bucket.source}::"SupplierSource"`})
    `);
    const activeRmIds = new Set(rms.filter((rm) => rm.deleted_at === null).map((rm) => rm.id));
    const scopedRmIds = new Set(inScope.map((row) => row.rm_id).filter((rmId) => activeRmIds.has(rmId)));
    // 4. Period rows FOR SHARE in rm_id order; 5. WO rows FOR UPDATE in id order.
    const scoped = found.filter((row) => scopedRmIds.has(row.rm_id));
    const finalized = await lockFinalizedWorkOrderPeriods(tx, scoped.map((row) => ({ rmId: row.rm_id, month: row.month, year: row.year })));
    const scopedIds = scoped.map((row) => row.id).sort((a, b) => a - b);
    const locked = scopedIds.length === 0 ? [] : await tx.$queryRaw<LockedWorkOrderRow[]>(Prisma.sql`
      SELECT id, rm_id, month, year, version, quantity, status, prodev_projection_id, created_by, updated_by FROM "rm_work_orders"
      WHERE id IN (${Prisma.join(scopedIds)}) AND item_id IS NULL ORDER BY id FOR UPDATE
    `);
    const lockedById = new Map(locked.map((row) => [row.id, row]));
    // BR25, BR30: only a DIAJUKAN unit approves; a legacy WO passes. The stage is read after the row locks.
    const foundById = new Map(found.map((row) => [row.id, row]));
    const lockedRefs = locked.map((row) => foundById.get(row.id)!);
    const unitsNow = await unitsOfWorkOrders(tx, lockedRefs);
    const legacy = await findLegacyWorkOrderIds(tx, locked.map((row) => row.id));
    const stages = await loadStages(tx, unitsNow.filter((unit, index) => unit && !legacy.has(lockedRefs[index]!.id)));
    const unitNowById = new Map(lockedRefs.map((row, index) => [row.id, unitsNow[index] ?? null]));
    const stageBlock = (workOrderId: number): "STALE_RM_WORK_ORDER" | "RECOMMENDATION_NOT_SUBMITTED" | null => {
      if (legacy.has(workOrderId)) return null;
      const unit = unitNowById.get(workOrderId) ?? null;
      // The unit moved since the unit lock (a group change): the lock no longer covers it, so the row fails and the client retries.
      if ((unit ? unitKeyOf(unit) : null) !== (lockedUnitKey.get(workOrderId) ?? null)) return "STALE_RM_WORK_ORDER";
      return stageOf(stages, unit) === "DIAJUKAN" ? null : "RECOMMENDATION_NOT_SUBMITTED";
    };

    // Classify in the order of flow.md; null means the row may be written.
    const classify = (row: { work_order_id: number; expected_version: number }): PurchaseRmCandidateBulkApproveCodeEnumDTO | null => {
      const current = lockedById.get(row.work_order_id);
      if (!current) return "NOT_FOUND";
      if (finalized.has(workOrderPeriodKey(current.rm_id, current.month, current.year))) return "RM_PERIOD_FINALIZED";
      const blocked = stageBlock(current.id);
      if (blocked) return blocked;
      if (current.version !== row.expected_version) return "STALE_RM_WORK_ORDER";
      if (current.status !== "DRAFT") return "NOT_DRAFT";
      // BR21, S14: the creator and the last updater never approve a Prodev Work Order (the single path throws 403).
      if (current.prodev_projection_id !== null && (current.created_by === actorEmail || current.updated_by === actorEmail)) return "SELF_APPROVAL";
      return null;
    };
    const codes = new Map(body.rows.map((row) => [row.work_order_id, classify(row)]));
    const writable = body.rows.filter((row) => codes.get(row.work_order_id) === null);

    // 6. Snapshot; 7. one guarded UPDATE; 8. change rows for the returned ids only.
    const snapshot = writable.length === 0 ? null : await findApprovalRateSnapshot(tx);
    // BR11, D09: the approver name and active signature id are read once, before the UPDATE, not per row.
    const approver = writable.length === 0 ? null : await findApproverSnapshot(tx, actorEmail);
    const approved = writable.length === 0 ? [] : await tx.$queryRaw<ApprovedWorkOrderRow[]>(Prisma.sql`
      UPDATE "rm_work_orders" wo
      SET status = 'APPROVED', approved_by = ${actorEmail}, approved_at = NOW() AT TIME ZONE 'UTC', exchange_rate_history_id = ${snapshot?.id ?? null},
          approved_by_name = ${approver?.name ?? null}, approved_signature_id = ${approver?.signatureId ?? null},
          version = wo.version + 1, updated_by = ${actorEmail}, updated_at = NOW() AT TIME ZONE 'UTC'
      FROM unnest(${writable.map((row) => row.work_order_id)}::int[], ${writable.map((row) => row.expected_version)}::int[]) AS v(id, expected_version)
      WHERE wo.id = v.id AND wo.status = 'DRAFT' AND wo.version = v.expected_version
      RETURNING wo.id, wo.rm_id, wo.month, wo.year, wo.version, wo.quantity, wo.status, wo.approved_by, wo.approved_at
    `);
    const approvedById = new Map(approved.map((row) => [row.id, row]));
    if (approved.length > 0) {
      await tx.rMWorkOrderChange.createMany({ data: approved.map((row) => {
        const before = lockedById.get(row.id)!;
        return {
          rm_id: row.rm_id, month: row.month, year: row.year, work_order_id: row.id, type: "APPROVED" as const,
          before: { quantity: before.quantity.toNumber(), status: before.status, version: before.version },
          after: {
            quantity: row.quantity.toNumber(), status: row.status, version: row.version,
            approved_by: actorEmail, approved_at: row.approved_at?.toISOString() ?? null,
            approved_signature_id: approver?.signatureId ?? null,
            exchange_rate_history_id: snapshot?.id ?? null,
            exchange_rate_fetched_at: snapshot?.fetched_at.toISOString() ?? null,
          },
          created_by: actorEmail,
        };
      }) });
    }

    const results = body.rows.map((row) => {
      const written = approvedById.get(row.work_order_id);
      if (written) {
        return { work_order_id: row.work_order_id, status: "APPROVED" as const, code: null, message: null, work_order: mapWorkOrder(written) };
      }
      // A row that passed classification but was not updated changed under a concurrent call.
      const code = codes.get(row.work_order_id) ?? "STALE_RM_WORK_ORDER";
      return { work_order_id: row.work_order_id, status: "FAILED" as const, code, message: BULK_APPROVE_MESSAGES[code], work_order: null };
    });
    return ResponsePurchaseRmCandidateBulkApproveSchema.parse({ approved_count: approved.length, failed_count: results.length - approved.length, results });
  });
};

export const saveCorrection = async (
  category: CandidateCategory,
  rmSlug: string,
  body: RequestPurchaseRmCandidateCorrectionDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateCorrectionDTO> => {
  assertCategoryPermission(category, "candidate-correction", actor);
  return prisma.$transaction(async (tx) => {
    const locked = await lockUnitsOfRmPeriod(tx, rmSlug, body.month, body.year);
    const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhereFor(category), "UPDATE");
    return saveCorrectionWithClient(tx, { id: rmId }, body, actorEmail, locked);
  });
};

export const deleteCorrection = async (
  category: CandidateCategory,
  rmSlug: string,
  body: RequestPurchaseRmCandidateCorrectionDeleteDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateCorrectionDeleteDTO> => {
  assertCategoryPermission(category, "candidate-correction", actor);
  await prisma.$transaction(async (tx) => {
    const locked = await lockUnitsOfRmPeriod(tx, rmSlug, body.month, body.year);
    const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhereFor(category), "UPDATE");
    await deleteCorrectionWithClient(tx, { id: rmId }, body, actorEmail, locked);
  });
  return { message: "Usulan koreksi dihapus" };
};

/** The bucket of `supplierWhereFor` as SQL values (fragrance flag and optional source). */
const supplierSqlFor = (supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" }): { isFragrance: boolean; source: "LOCAL" | "IMPORT" | null } => ({
  isFragrance: supplierWhere.is_fragrance,
  source: supplierWhere.source ?? null,
});

const listCandidatesForSupplierWhere = async (
  query: QueryPurchaseRmCandidateDTO,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  actor: RequestUser,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
  const now = new Date();
  const month = query.month ?? now.getMonth() + 1;
  const year = query.year ?? now.getFullYear();

  // Review F1, r2 F4: scope to the bucket, drop fully allocated Work Orders, order, and limit in SQL,
  // so the 500-row cap bounds the ids the database returns.
  // BR24, BR30: the Work Orders of a DRAFT unit are not listed; legacy Work Orders stay.
  const { visibleIds, releasedIds } = await findVisibleOpenWorkOrders(prisma, supplierSqlFor(supplierWhere), month, year, actor);
  const rowsRead = visibleIds.length === 0 ? [] : await prisma.rMWorkOrder.findMany({
    where: {
      id: { in: visibleIds },
      // Old rows only (BR21, N4): an item Work Order (S3b) is not a candidate until S4.
      item_id: null,
      rm: {
        deleted_at: null,
        supplier_materials: {
          some: { is_preferred: true, supplier: { deleted_at: null, ...supplierWhere } },
        },
      },
    },
    include: {
      exchange_rate_history: { select: { usd_sell: true, cny_sell: true, eur_sell: true, jpy_sell: true, fetched_at: true } },
      rm: {
        include: {
          unit: true,
          supplier_materials: {
            where: { is_preferred: true, supplier: { ...supplierWhere, deleted_at: null } },
            orderBy: { id: "asc" },
            // DB invariant: supplier_materials_one_preferred_per_rm is a partial unique index.
            take: 1,
            select: { unit_price: true, currency: true, min_buy: true, supplier: { select: { slug: true, name: true, source: true } } },
          },
        },
      },
    },
    orderBy: [{ rm: { name: "asc" } }, { rm: { slug: "asc" } }, { id: "asc" }],
    take: MAX_CANDIDATES,
  });
  const rows = rowsRead.filter(hasKey("rm_id")).filter(hasKey("rm"));
  // Audit #6: a Work Order stays a candidate while it has quantity left, whatever other PO exist.
  // Same batched sum as the server cap, so the remainder is what add-to-draft accepts.
  const allocatedByWorkOrder = rows.length === 0 ? new Map<number, Prisma.Decimal>() : await poService.fetchReservedByWorkOrder(prisma, rows.map((row) => row.id));
  const remainingOf = (row: (typeof rows)[number]): Prisma.Decimal =>
    Prisma.Decimal.max(0, row.quantity.sub(allocatedByWorkOrder.get(row.id) ?? 0));
  const open = rows.filter((row) => remainingOf(row).gt(0));
  // Audit review F3: BR-1 keeps one Work Order PO per RM per month. Add to draft dates the PO today,
  // so show which active PO of this month holds the RM; the rest goes into that PO.
  const activePoByRm = await poService.findActivePoByRm(prisma, open.map((row) => row.rm_id), now);

  // BR21: a correction belongs to the General recommendation; a Prodev or Discontinue bucket has none (BR11). One
  // batched read of the Projection labels serves every Prodev bucket of the page (N10).
  const generalRows = open.filter((row) => row.source === "GENERAL");
  const labels = await loadProdevProjectionLabels(prisma, open.flatMap((row) => (row.prodev_projection_id ? [row.prodev_projection_id] : [])));
  const corrections = generalRows.length === 0 ? [] : await prisma.rMRecommendationCorrection.findMany({
    where: { month, year, item_id: null, rm_id: { in: generalRows.map((row) => row.rm_id) } },
  });
  const correctionByRm = new Map(corrections.filter(hasKey("rm_id")).map((correction) => [correction.rm_id, {
    quantity: correction.quantity?.toNumber() ?? null, reason: correction.reason,
    version: correction.version, updated_by: correction.updated_by, updated_at: correction.updated_at,
  }]));

  return ResponsePurchaseRmCandidateBucketSchema.array().parse(open.flatMap((row) => {
    const preferred = row.rm.supplier_materials[0];
    if (!preferred) return [];
    return [{
      rm_slug: row.rm.slug,
      rm_code: row.rm.barcode,
      rm_name: row.rm.name,
      uom: row.rm.unit?.name ?? null,
      month: row.month,
      year: row.year,
      approved_qty: row.quantity.toNumber(),
      work_order_id: row.id,
      work_order_version: row.version,
      work_order_status: row.status,
      work_order_quantity: row.quantity.toNumber(),
      work_order_released: releasedIds.has(row.id),
      remaining_qty: remainingOf(row).toNumber(),
      active_po: visibleActivePo(activePoByRm.get(row.rm_id), actor),
      work_order_source: workOrderSourceOf(row, labels),
      correction: row.source === "GENERAL" ? correctionByRm.get(row.rm_id) ?? null : null,
      supplier_slug: preferred.supplier.slug,
      supplier_name: preferred.supplier.name,
      source: preferred.supplier.source,
      unit_price: preferred.unit_price.toNumber(),
      currency: preferred.currency,
      min_buy: preferred.min_buy?.toNumber() ?? null,
      locked_rate: row.status === "APPROVED" && row.exchange_rate_history && isValidSnapshot(row.exchange_rate_history)
        ? {
            rates: {
              USD: row.exchange_rate_history.usd_sell.toNumber(),
              CNY: row.exchange_rate_history.cny_sell.toNumber(),
              EUR: row.exchange_rate_history.eur_sell.toNumber(),
              JPY: row.exchange_rate_history.jpy_sell.toNumber(),
            },
            fetched_at: row.exchange_rate_history.fetched_at,
          }
        : null,
    }];
  }));
};

/**
 * The active PO can belong to another purchase category. Show its slug, number, and supplier only
 * when the actor can read that category; otherwise only the status, so the rule is still explained.
 */
const visibleActivePo = (
  activePo: poService.ActivePoForRm | undefined,
  actor: RequestUser,
): ResponsePurchaseRmCandidateBucketDTO["active_po"] => {
  if (!activePo) return null;
  const readable = purchaseOrderCategoriesForAction(actor, "read").includes(activePo.category);
  return readable
    ? { slug: activePo.slug, po_number: activePo.po_number, status: activePo.status, supplier_slug: activePo.supplier_slug }
    : { slug: null, po_number: null, status: activePo.status, supplier_slug: null };
};

const withSupplierDraftLock = async <T>(supplierSlug: string, requestKey: DraftRequestKey, action: () => Promise<T>): Promise<T> => {
  try {
    return await advisoryLockPrisma.$transaction(async (lockTx) => {
      // Lock order: request key, then supplier (see addToDraft).
      await lockDraftRequestKey(lockTx, requestKey);
      await lockTx.$queryRaw<Array<{ lock_acquired: string }>>(Prisma.sql`
        SELECT pg_advisory_xact_lock(
          hashtext(${DRAFT_LOCK_NAMESPACE}),
          hashtext(${supplierSlug})
        )::text AS lock_acquired
      `);
      // ponytail: The locked outer transaction deliberately delegates PO writes to their existing
      // transactions. They acquire no advisory locks, so lock ordering cannot cycle; the dedicated,
      // capped lock pool also cannot starve the main pool needed by nested PO transactions.
      return action();
    }, { timeout: 30_000 });
  } catch (error) {
    return mapDraftLockTimeout(error, "Candidate draft sedang diproses; coba lagi", "PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT");
  }
};

const assertCandidateScope = async (
  tx: Prisma.TransactionClient,
  rmSlug: string,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  lock: "SHARE" | "UPDATE" = "SHARE",
): Promise<{ rmId: string }> => {
  // Work Order writers lock the RM row exclusively, matching Forecast RM.
  const rms = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT id FROM "raw_materials"
    WHERE slug = ${rmSlug} AND deleted_at IS NULL
    ${lock === "UPDATE" ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`}
  `);
  const rm = rms[0];
  if (!rm) throw new ForbiddenError(forbiddenMessage);

  const preferred = await tx.supplierMaterial.findMany({
    where: { raw_material_id: rm.id, is_preferred: true, supplier: { deleted_at: null } },
    select: { supplier: { select: { is_fragrance: true, source: true } } },
  });
  if (preferred.length !== 1 || preferred[0]?.supplier.is_fragrance !== supplierWhere.is_fragrance
    || (supplierWhere.source !== undefined && preferred[0].supplier.source !== supplierWhere.source)) {
    throw new ForbiddenError(forbiddenMessage);
  }
  return { rmId: rm.id };
};

const assertCandidateSupplierScope = async (
  tx: Prisma.TransactionClient,
  rmSlug: string,
  supplierSlug: string,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  workOrderId: number,
  expectedVersion: number,
  month: number,
  year: number,
): Promise<void> => {
  const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhere);
  const selected = await tx.supplierMaterial.findFirst({
    where: { raw_material_id: rmId, supplier: { slug: supplierSlug, deleted_at: null, ...supplierWhere } },
    select: { id: true },
  });
  if (!selected) throw new ForbiddenError(forbiddenMessage);
  const workOrders = await tx.$queryRaw<Array<{ id: number; version: number; status: "DRAFT" | "APPROVED"; rm_id: string; month: number; year: number }>>(Prisma.sql`
    SELECT id, version, status, rm_id, month, year FROM "rm_work_orders"
    WHERE id = ${workOrderId} AND rm_id = ${rmId} AND month = ${month} AND year = ${year} FOR UPDATE
  `);
  const workOrder = workOrders[0];
  if (!workOrder || workOrder.status !== "APPROVED") throw new ForbiddenError(forbiddenMessage);
  if (workOrder.version !== expectedVersion) throw new ConflictError("Work Order berubah. Muat ulang Candidates", "STALE_RM_WORK_ORDER");
};

const addCandidateToDraft = async (
  rmSlug: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actorEmail: string,
  actor: RequestUser,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  key: DraftRequestKey,
): Promise<ResponsePurchaseOrderDTO> => {
    // The key row commits with the qty change in the draft write transaction, or not at all.
    const hooks: poService.CandidateDraftHooks = {
      assert: (tx) => assertCandidateSupplierScope(tx, rmSlug, body.supplier_slug, supplierWhere, body.work_order_id, body.expected_work_order_version, body.month, body.year),
      afterWrite: (tx, poId) => storeDraftRequest(tx, key, poId),
    };
    // BR8: the draft currency is the link currency of (supplier, RM); one PO has one currency.
    const link = await prisma.supplierMaterial.findFirst({
      where: { supplier: { slug: body.supplier_slug }, raw_material: { slug: rmSlug } },
      select: { currency: true },
    });
    const linkCurrency = link?.currency;
    if (linkCurrency !== undefined && body.currency !== linkCurrency) {
      throw new ConflictError("Mata uang harga supplier berubah; muat ulang lalu coba lagi", "STALE_PURCHASE_ORDER_VERSION");
    }
    // BR4: the default date follows the WO month, so the date rule of the new draft accepts it.
    const defaultPoDate = addToPoDefaultDate(workOrderMonthKey(body.month, body.year));
    // D4 (2026-10-23): a merge keeps the draft rate; the entered rate applies only to a new draft.
    // BR5: only a draft dated in the month of that same default date can take the WO.
    const draft = linkCurrency
      ? (await findMergeDrafts(prisma, rmSlug, [{ supplier_slug: body.supplier_slug, currency: linkCurrency }], defaultPoDate)).get(body.supplier_slug) ?? null
      : null;
    const exchangeFields = body.currency === "IDR"
      ? {}
      : { exchange_rate: body.exchange_rate, exchange_rate_date: new Date(body.exchange_rate_date) };

    if (!draft) {
      const createBody = RequestPurchaseOrderSchema.pick({ supplier_slug: true, po_date: true, currency: true, expected_delivery_date: true, exchange_rate: true, exchange_rate_date: true, notes: true, items: true, charges: true, payment_terms: true })
        .required({ supplier_slug: true, po_date: true, items: true }).parse({
          supplier_slug: body.supplier_slug,
          po_date: defaultPoDate,
          currency: body.currency,
          ...exchangeFields,
          items: [{ rm_slug: rmSlug, ordered_qty: body.qty, manual_qty: 0, unit_price: body.unit_price,
            allocations: [{ work_order_id: body.work_order_id, allocated_qty: body.qty }] }],
        });
      return ResponsePurchaseOrderSchema.parse(await poService.createDraft(createBody, actor, hooks, actorEmail));
    }

    const detail = await poService.detailForWrite(draft.slug, actor);
    if (detail.currency !== linkCurrency) {
      throw new ConflictError("Mata uang draft berubah; muat ulang lalu coba lagi", "STALE_PURCHASE_ORDER_VERSION");
    }
    const currentItems = detail.items ?? [];
    const existing = currentItems.find((item) => item.rm.slug === rmSlug);
    const items: NonNullable<z.output<typeof RequestPurchaseOrderSchema>["items"]> = currentItems.map((item) => ({
      item_slug: item.slug,
      rm_slug: item.rm.slug,
      ordered_qty: item.ordered_qty + (item.rm.slug === rmSlug ? body.qty : 0),
      manual_qty: item.manual_qty,
      unit_price: item.unit_price,
      expected_delivery_date: item.expected_delivery_date,
      notes: item.notes,
      override_reason: item.override_reason,
      // Replace rewrites every line, so the stored reason goes back in (AC30).
      manual_reason: detail.item_extras?.[item.slug]?.manual_reason ?? null,
      allocations: item.allocations.map((allocation) => ({
        work_order_id: allocation.work_order_id,
        allocated_qty: allocation.allocated_qty + (item.rm.slug === rmSlug && allocation.work_order_id === body.work_order_id ? body.qty : 0),
      })).concat(item.rm.slug === rmSlug && !item.allocations.some((allocation) => allocation.work_order_id === body.work_order_id)
        ? [{ work_order_id: body.work_order_id, allocated_qty: body.qty }]
        : []),
    }));
    if (!existing) items.push({ rm_slug: rmSlug, ordered_qty: body.qty, manual_qty: 0, unit_price: body.unit_price, expected_delivery_date: null, notes: null, override_reason: null,
      allocations: [{ work_order_id: body.work_order_id, allocated_qty: body.qty }] });

    const replaceBody = RequestPurchaseOrderSchema.pick({ supplier_slug: true, po_date: true, currency: true, expected_delivery_date: true, exchange_rate: true, exchange_rate_date: true, notes: true, expected_version: true, charges: true, payment_terms: true, items: true })
      .required({ supplier_slug: true, po_date: true, expected_version: true, items: true }).parse({
        supplier_slug: detail.supplier.slug,
        po_date: detail.po_date,
        // Without it replaceDraft falls back to the supplier currency and re-denominates the draft.
        currency: detail.currency,
        expected_delivery_date: detail.expected_delivery_date,
        exchange_rate: detail.exchange_rate,
        exchange_rate_date: detail.exchange_rate_date,
        notes: detail.notes,
        expected_version: detail.version,
        charges: (detail.charges ?? []).map((charge) => charge.percent_value === null
          ? { label: charge.label, charge_type: "FIXED" as const, fixed_amount: charge.amount, category_slug: charge.category.slug }
          : { label: charge.label, charge_type: "PERCENT" as const, percent_value: charge.percent_value, category_slug: charge.category.slug }),
        payment_terms: (detail.payment_terms ?? []).map((term) => ({ percent_of_total: term.percent_of_total, due_date: term.due_date })),
        items,
      });
    return ResponsePurchaseOrderSchema.parse(await poService.replaceDraft(draft.slug, replaceBody, actor, hooks, actorEmail));
};
