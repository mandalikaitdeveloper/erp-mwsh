import { hashRequest } from "../../../../../lib/idempotency.js";
import { Prisma, type ItemType } from "@prisma/client";
import prisma,{ advisoryLockPrisma } from "../../../../../config/prisma.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../../../../lib/errors.js";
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
import { ResponsePurchaseRmCandidateBucketSchema, ResponsePurchaseRmCandidateBulkApproveSchema, ResponsePurchaseRmCandidateWorkOrderSchema } from "./candidates.schema.js";
import { SUPPLIER_CATEGORY, takeSharedDomainLock } from "../../../../../lib/locks.js";
import * as poService from "../po.service.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { assertPurchaseOrderPermission, derivePurchaseOrderCategory, PURCHASE_ORDER_PERMISSIONS, purchaseOrderCategoriesForAction, RESERVING_PO_STATUSES, supplierCategoryFilter, workOrderMonthKey } from "../../internal/purchase-order.shared.js";
import { addToPoDefaultDate } from "@erp/shared/purchase/po/po-date-rule";
import { findDraftRequest, lockDraftRequestKey, mapDraftLockTimeout, storeDraftRequest, type DraftRequestKey } from "../../internal/draft-request.shared.js";
import { approveWorkOrderWithClient, deleteCorrectionWithClient, findApprovalRateSnapshot, lockFinalizedItemPeriods, lockWritableItem, mapWorkOrder, saveCorrectionWithClient, workOrderPeriodKey } from "../../../forecast/rm/internal/rm-work-order.shared.js";
import { loadProdevProjectionLabels, workOrderSourceOf } from "../../internal/prodev-projection.shared.js";

import { findApproverSnapshot } from "../../../forecast/internal/sign-off/sign-off.shared.js";
import { assertApprovalReleased, assertLockedWorkOrderUnits, lockUnitsOfItemPeriod, lockUnitsOfWorkOrderId, stageMessages, type LockedWorkOrderUnits } from "../../../forecast/internal/sign-off/recommendation-gate.shared.js";
import { assertLegacyUnitsOpen, resolveUnitFlows, type UnitFlowState } from "../../../forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { changeRowUnitIdentityOf } from "../../../forecast/internal/sign-off/recommendation-unit-identity.shared.js";
import { computeRecommendationStates, findLegacyWorkOrderIds, loadStages, lockUnits, stageOf, unitKeyOf, unitsOfWorkOrders } from "../../../forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../forecast/internal/sign-off/sign-off-content.shared.js";
import { findTotalsScopeIds, findWorkOrderFlows, loadAllocatedTotals } from "./candidates.totals.shared.js";
import { readInSnapshot } from "./candidates.snapshot.shared.js";
import { existsLegacyOpenWorkOrder } from "./candidates.open-work-orders.shared.js";
import { findVisibleOpenWorkOrders } from "./candidates.units.shared.js";
import type { RequestUser } from "../../../../../types/index.js";
import { findMergeDrafts, listSuppliersForItemWithClient } from "../suppliers/suppliers.service.js";
import type { ResponsePurchaseRmSupplierCompareDTO } from "../suppliers/suppliers.schema.js";


type SnapshotRow = { usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null; fetched_at: Date };
// Mirrors VALID_SNAPSHOT_WHERE (rm-work-order.shared.ts) for rows locked before the predicate existed.
const isValidSnapshot = (s: SnapshotRow): s is SnapshotRow & { jpy_sell: Prisma.Decimal } =>
  s.jpy_sell !== null && s.usd_sell.gt(0) && s.cny_sell.gt(0) && s.eur_sell.gt(0) && s.jpy_sell.gt(0);
const DRAFT_LOCK_NAMESPACE = "purchase:po:candidate-draft";
const forbiddenMessage = "Anda tidak memiliki akses ke Kebutuhan dari WO ini";

type CandidateCategory = "FRAGRANCE" | "LOCAL" | "IMPORT";

/** The two forecast keys that read the totals of Kandidat WO (R36), and the two candidate actions that read the legacy rows. */
const FORECAST_TOTALS_KEYS = [PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve] as const;
const CANDIDATE_LEGACY_ACTIONS = ["candidate-approve", "candidate-correction"] as const;

const assertCategoryPermission = (
  category: CandidateCategory,
  action: "read" | "write" | "candidate-approve" | "candidate-correction",
  actor: RequestUser,
): void => assertPurchaseOrderPermission(actor, {
  is_fragrance: category === "FRAGRANCE",
  source: category === "IMPORT" ? "IMPORT" : "LOCAL",
}, action);

const supplierWhereFor = (category: CandidateCategory): { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" } => supplierCategoryFilter(category);

/** Who reads the list: the scope of the rows (a forecast key reads the totals of the new flow) and the price access per flow (L1-R2-F7). */
type ListAccess = { forecastReader: boolean; readsPrice: (flow: "LEGACY" | "RECOMMENDATION") => boolean };

const legacyClosedMessage = "Tidak ada unit lama yang masih terbuka. Kebutuhan dari WO hanya dibaca lewat izin Rekomendasi";

/**
 * The totals read of Kandidat WO (BR21, BR27, R36, AC28b, AC28d). `forecast:rm:submit` or `forecast:rm:approve` reads the
 * totals of the new flow and the legacy rows. A candidate key of the category (`candidate-approve` or `candidate-correction`)
 * reads the unfinished legacy units only, and gets 403 when the category holds none. `purchase:po:<category>:read` alone is 403.
 */
export const listCandidates = async (
  category: CandidateCategory,
  query: QueryPurchaseRmCandidateDTO,
  actor: RequestUser,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
  const forecastReader = actor.is_system || FORECAST_TOTALS_KEYS.some((key) => actor.perms.includes(key));
  if (!forecastReader && !CANDIDATE_LEGACY_ACTIONS.some((action) => actor.perms.includes(PURCHASE_ORDER_PERMISSIONS[category][action]))) {
    throw new ForbiddenError(`One permission required: ${FORECAST_TOTALS_KEYS.join(", ")}`);
  }
  await assertApprovalReleased(prisma);
  // S05, L1-R1-F3, L1-R2-F3: the supplier price data is Purchase data, decided per row. The read key of the category (and the system
  // role) opens the price of every row. A candidate key of the category (approve or correction) opens the legacy rows only: it
  // never gave access to the totals of the new flow. A token with only forecast keys gets null in the four price fields.
  const holds = (action: "read" | (typeof CANDIDATE_LEGACY_ACTIONS)[number]): boolean =>
    actor.is_system || actor.perms.includes(PURCHASE_ORDER_PERMISSIONS[category][action]);
  const readsAllPrices = holds("read");
  const readsLegacyPrices = readsAllPrices || CANDIDATE_LEGACY_ACTIONS.some(holds);
  const access: ListAccess = { forecastReader, readsPrice: (flow) => (flow === "LEGACY" ? readsLegacyPrices : readsAllPrices) };
  return readInSnapshot(prisma, (db) => listCandidatesForSupplierWhere(db, query, supplierWhereFor(category), actor, access));
};

export const listSuppliers = async (
  category: CandidateCategory,
  itemId: string,
  actor: RequestUser,
): Promise<ResponsePurchaseRmSupplierCompareDTO> => {
  assertCategoryPermission(category, "read", actor);
  return prisma.$transaction(async (tx) => {
    const supplierWhere = supplierWhereFor(category);
    await assertCandidateScope(tx, itemId, supplierWhere);
    return listSuppliersForItemWithClient(tx, itemId, supplierWhere);
  });
};

// Scope of an Add To PO key: the operation, the actor, and the category route it was sent to.
const draftRequestScope = (category: CandidateCategory, actor: RequestUser): string =>
  `candidate-draft:${category}:${actor.id}`.slice(0, 64);
const hashDraftRequest = (itemId: string, body: RequestPurchaseRmCandidateDraftActionDTO): string => {
  const { idempotency_key: _key, ...payload } = body;
  return hashRequest({ item_id: itemId, ...payload });
};

export const addToDraft = async (
  category: CandidateCategory,
  itemId: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<{ data: ResponsePurchaseOrderDTO; replayed: boolean }> => {
  assertCategoryPermission(category, "write", actor);
  const supplierWhere = supplierWhereFor(category);
  const key = { scope: draftRequestScope(category, actor), key: body.idempotency_key, hash: hashDraftRequest(itemId, body) };
  // The key lock comes first and serializes every request with this key, whatever its supplier (Codex r2 A-F2);
  // the supplier lock then serializes draft writes of one supplier. The order is fixed, so no cycle.
  return withSupplierDraftLock(body.supplier_slug, key, async () => {
    const replay = await findDraftRequest(prisma, key);
    if (replay) {
      // detailForWrite skips the PO read check: prove the draft is still in this route's category (Codex r2 A-F1).
      if (!matchesSupplierWhere(replay.supplier, supplierWhere)) throw new ForbiddenError(forbiddenMessage);
      return { data: ResponsePurchaseOrderSchema.parse(await poService.detailForWrite(replay.slug, actor)), replayed: true };
    }
    // L1-R2-F1, N9: a new request is a write. The release guard comes after the permission check and the replay (a replay reads the
    // old result only) and before the scope check and the allocation gate.
    await assertApprovalReleased(prisma);
    // Scope must be proven before detailForWrite, which skips the PO read-permission check.
    await prisma.$transaction((tx) => assertCandidateSupplierScope(
      tx, itemId, body.supplier_slug, supplierWhere,
      body.work_order_id, body.expected_work_order_version, body.month, body.year,
    ));
    return { data: await addCandidateToDraft(itemId, body, actorEmail, actor, supplierWhere, key), replayed: false };
  });
};

const matchesSupplierWhere = (
  supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" },
  where: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
): boolean => supplier.is_fragrance === where.is_fragrance && (where.source === undefined || supplier.source === where.source);

/**
 * The closure guard of an old per-unit endpoint (BR21, BR27, AC27c, AC28), run after the unit lock and the item lock. The
 * lock set is checked first (409 STALE_RM_WORK_ORDER when the unit of a WO moved since the lock), then only an unfinished
 * legacy unit passes: 409 RECOMMENDATION_FLOW_UNIT for a new-flow unit, 409 RECOMMENDATION_LEGACY_CLOSED for a finished one.
 * A WO without a unit (an item in no group) has nothing to check and keeps its old answer.
 * `workOrderExists` is true when the caller found the WO of its own request after the locks. The first read of the lock set
 * (`lockUnitsOfWorkOrderId`) answers null for a WO that was not visible then. Such a WO was created after that read, so no unit
 * lock covers it: 409 STALE_RM_WORK_ORDER, and the client retries with the locks in order (L1-R1-F1, D14).
 */
const assertLegacyUnitsOpenAfterLock = async (
  tx: Prisma.TransactionClient,
  locked: LockedWorkOrderUnits | null,
  options: { workOrderExists?: boolean } = {},
): Promise<void> => {
  if (!locked) {
    if (options.workOrderExists) throw new ConflictError(stageMessages.changed, "STALE_RM_WORK_ORDER");
    return;
  }
  const current = await assertLockedWorkOrderUnits(tx, locked.refs, locked.units);
  await assertLegacyUnitsOpen(tx, current.filter((unit): unit is SignOffUnit => unit !== null));
};

export const approveWorkOrder = async (
  category: CandidateCategory,
  itemId: string,
  body: RequestPurchaseRmCandidateApproveDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateWorkOrderDTO> => {
  assertCategoryPermission(category, "candidate-approve", actor);
  // L1-R1-F2, N9: after the permission check and before the unit classification, as the reads.
  await assertApprovalReleased(prisma);
  return prisma.$transaction(async (tx) => {
    // Bucket scope and the approval share one transaction so the item cannot
    // move buckets between the check and the write.
    // The unit lock comes before the item row lock (flow.md → Concurrency).
    const locked = await lockUnitsOfWorkOrderId(tx, body.work_order_id);
    const item = await assertCandidateScope(tx, itemId, supplierWhereFor(category), "UPDATE");
    // S05: the unit lock read the WO by id alone. A WO that is not of this item and period answers the same 404 as an id that
    // does not exist, before any unit answer.
    const own = await tx.rMWorkOrder.findFirst({ where: { id: body.work_order_id, item_id: item.itemId, month: body.month, year: body.year }, select: { id: true } });
    if (!own) throw new NotFoundError("Workorder tidak ditemukan");
    await assertLegacyUnitsOpenAfterLock(tx, locked, { workOrderExists: true });
    const approved = await approveWorkOrderWithClient(tx, { id: item.itemId, itemType: item.itemType }, body, actorEmail, locked);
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
  RECOMMENDATION_FLOW_UNIT: "Work Order ini disetujui lewat approval Rekomendasi, bukan approve per baris",
  RECOMMENDATION_LEGACY_CLOSED: "Unit Rekomendasi lama sudah selesai teralokasi. Work Order tidak bisa di-approve",
};
type LockedWorkOrderRow = {
  id: number; item_id: string; item_type: ItemType; month: number; year: number; version: number; quantity: Prisma.Decimal; status: "DRAFT" | "APPROVED";
  prodev_projection_id: string | null; created_by: string | null; updated_by: string | null;
};
type ApprovedWorkOrderRow = LockedWorkOrderRow & { approved_by: string | null; approved_at: Date | null };

/**
 * Bulk WO approval (BR2, flow.md → Bulk WO approval): one transaction, set-based, the single-row
 * lock order (item, period, WO). It takes item Work Orders only (BR4), General, Prodev, and Discontinue; an old RM Work
 * Order id fails as NOT_FOUND.
 * A failed row is not written and does not stop the others.
 */
export const approveWorkOrdersBulk = async (
  category: CandidateCategory,
  body: RequestPurchaseRmCandidateBulkApproveDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateBulkApproveDTO> => {
  assertCategoryPermission(category, "candidate-approve", actor);
  await assertApprovalReleased(prisma);
  const bucket = supplierSqlFor(supplierWhereFor(category));
  const ids = body.rows.map((row) => row.work_order_id);
  return prisma.$transaction(async (tx) => {
    // 0. BR18: the candidate category cannot change before commit; shared, so bulk calls run together.
    await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
    // 1. Every sent id → its item and period (plain read). Item Work Orders of any source (BR4; S9a BR12, S9b BR11).
    const found = (await tx.rMWorkOrder.findMany({ where: { id: { in: ids }, item_id: { not: null } }, select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true } })).filter(hasKey("item_id"));
    // Unit locks SHARED (ascending key) before the item row locks (flow.md → Concurrency).
    const lockedUnits = await unitsOfWorkOrders(tx, found);
    await lockUnits(tx, lockedUnits, "SHARED");
    const lockedUnitKey = new Map(found.map((row, index) => [row.id, lockedUnits[index] ? unitKeyOf(lockedUnits[index]!) : null]));
    const itemIds = [...new Set(found.map((row) => row.item_id))].sort();
    // 2. Item rows FOR UPDATE in id order, as the single-row path.
    const items = itemIds.length === 0 ? [] : await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>(Prisma.sql`
      SELECT id, deleted_at FROM "items" WHERE id IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE
    `);
    // 3. Items whose active preferred supplier is exactly one supplier of the route category (BR5).
    const inScope = itemIds.length === 0 ? [] : await tx.$queryRaw<Array<{ item_id: string }>>(Prisma.sql`
      SELECT sm.item_id FROM "item_suppliers" sm JOIN "suppliers" s ON s.id = sm.supplier_id
      WHERE sm.item_id IN (${Prisma.join(itemIds)}) AND sm.is_preferred = true AND s.deleted_at IS NULL
      GROUP BY sm.item_id
      HAVING COUNT(*) = 1 AND bool_and(s.is_fragrance = ${bucket.isFragrance}
        ${bucket.source === null ? Prisma.empty : Prisma.sql`AND s.source = ${bucket.source}::"SupplierSource"`})
    `);
    const activeItemIds = new Set(items.filter((item) => item.deleted_at === null).map((item) => item.id));
    const scopedItemIds = new Set(inScope.map((row) => row.item_id).filter((itemId) => activeItemIds.has(itemId)));
    // 4. Period rows FOR SHARE in item_id order; 5. WO rows FOR UPDATE in id order.
    const scoped = found.filter((row) => scopedItemIds.has(row.item_id));
    const finalized = await lockFinalizedItemPeriods(tx, scoped.map((row) => ({ itemId: row.item_id, month: row.month, year: row.year })));
    const scopedIds = scoped.map((row) => row.id).sort((a, b) => a - b);
    const locked = scopedIds.length === 0 ? [] : await tx.$queryRaw<LockedWorkOrderRow[]>(Prisma.sql`
      SELECT id, item_id, item_type, month, year, version, quantity, status, prodev_projection_id, created_by, updated_by FROM "rm_work_orders"
      WHERE id IN (${Prisma.join(scopedIds)}) AND item_id IS NOT NULL ORDER BY id FOR UPDATE
    `);
    const lockedById = new Map(locked.map((row) => [row.id, row]));
    // BR25, BR30: only a DIAJUKAN unit approves; a legacy WO passes. The stage is read after the row locks.
    const foundById = new Map(found.map((row) => [row.id, row]));
    const lockedRefs = locked.map((row) => foundById.get(row.id)!);
    const unitsNow = await unitsOfWorkOrders(tx, lockedRefs);
    const legacy = await findLegacyWorkOrderIds(tx, locked.map((row) => row.id));
    const stages = await loadStages(tx, unitsNow.filter((unit, index) => unit && !legacy.has(lockedRefs[index]!.id)));
    const unitNowById = new Map(lockedRefs.map((row, index) => [row.id, unitsNow[index] ?? null]));
    // BR21, BR27: the flow of every unit of the request in one read (D09), under the unit locks.
    const distinctUnits = [...new Map(unitsNow.filter((unit): unit is SignOffUnit => unit !== null).map((unit) => [unitKeyOf(unit), unit])).values()];
    const unitFlows = distinctUnits.length === 0 ? new Map<string, UnitFlowState>() : await resolveUnitFlows(tx, distinctUnits);
    // The unit moved since the unit lock (a group change): the lock no longer covers it, so the row fails and the client retries.
    const unitMoved = (workOrderId: number): boolean => {
      const unit = unitNowById.get(workOrderId) ?? null;
      return (unit ? unitKeyOf(unit) : null) !== (lockedUnitKey.get(workOrderId) ?? null);
    };
    const closureBlock = (workOrderId: number): "RECOMMENDATION_FLOW_UNIT" | "RECOMMENDATION_LEGACY_CLOSED" | null => {
      const unit = unitNowById.get(workOrderId) ?? null;
      if (!unit) return null;
      const state = unitFlows.get(unitKeyOf(unit));
      if (!state || state.flow !== "LEGACY") return "RECOMMENDATION_FLOW_UNIT";
      return state.finished ? "RECOMMENDATION_LEGACY_CLOSED" : null;
    };
    // BR25, BR30: only a DIAJUKAN unit approves; a legacy WO passes.
    const stageBlock = (workOrderId: number): "RECOMMENDATION_NOT_SUBMITTED" | null => {
      if (legacy.has(workOrderId)) return null;
      return stageOf(stages, unitNowById.get(workOrderId) ?? null) === "DIAJUKAN" ? null : "RECOMMENDATION_NOT_SUBMITTED";
    };

    // Classify in the order of flow.md; null means the row may be written.
    const classify = (row: { work_order_id: number; expected_version: number }): PurchaseRmCandidateBulkApproveCodeEnumDTO | null => {
      const current = lockedById.get(row.work_order_id);
      if (!current) return "NOT_FOUND";
      if (finalized.has(workOrderPeriodKey(current.item_id, current.month, current.year))) return "RM_PERIOD_FINALIZED";
      if (unitMoved(current.id)) return "STALE_RM_WORK_ORDER";
      const closed = closureBlock(current.id);
      if (closed) return closed;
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
      RETURNING wo.id, wo.item_id, wo.item_type, wo.month, wo.year, wo.version, wo.quantity, wo.status, wo.approved_by, wo.approved_at
    `);
    const approvedById = new Map(approved.map((row) => [row.id, row]));
    if (approved.length > 0) {
      await tx.rMWorkOrderChange.createMany({ data: approved.map((row) => {
        const before = lockedById.get(row.id)!;
        return {
          item_id: row.item_id, item_type: row.item_type, month: row.month, year: row.year, work_order_id: row.id, type: "APPROVED" as const,
          // A29: the unit that holds the WO now (the unit locks and the identity check above make it the unit at the write).
          ...changeRowUnitIdentityOf(unitNowById.get(row.id) ?? null),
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
  itemId: string,
  body: RequestPurchaseRmCandidateCorrectionDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateCorrectionDTO> => {
  assertCategoryPermission(category, "candidate-correction", actor);
  await assertApprovalReleased(prisma);
  return prisma.$transaction(async (tx) => {
    const locked = await lockUnitsOfItemPeriod(tx, itemId, body.month, body.year);
    const item = await assertCandidateScope(tx, itemId, supplierWhereFor(category), "UPDATE");
    await assertLegacyUnitsOpenAfterLock(tx, locked);
    return saveCorrectionWithClient(tx, { id: item.itemId, itemType: item.itemType }, body, actorEmail, locked);
  });
};

export const deleteCorrection = async (
  category: CandidateCategory,
  itemId: string,
  body: RequestPurchaseRmCandidateCorrectionDeleteDTO,
  actor: RequestUser,
  actorEmail: string,
): Promise<ResponsePurchaseRmCandidateCorrectionDeleteDTO> => {
  assertCategoryPermission(category, "candidate-correction", actor);
  await assertApprovalReleased(prisma);
  await prisma.$transaction(async (tx) => {
    const locked = await lockUnitsOfItemPeriod(tx, itemId, body.month, body.year);
    const item = await assertCandidateScope(tx, itemId, supplierWhereFor(category), "UPDATE");
    await assertLegacyUnitsOpenAfterLock(tx, locked);
    await deleteCorrectionWithClient(tx, { id: item.itemId, itemType: item.itemType }, body, actorEmail, locked);
  });
  return { message: "Usulan koreksi dihapus" };
};

/** The bucket of `supplierWhereFor` as SQL values (fragrance flag and optional source). */
const supplierSqlFor = (supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" }): { isFragrance: boolean; source: "LOCAL" | "IMPORT" | null } => ({
  isFragrance: supplierWhere.is_fragrance,
  source: supplierWhere.source ?? null,
});

/**
 * The list read. `db` is the snapshot transaction of `listCandidates` (L1-R1-F5): the scope, the flows, the legacy scan, the rows, the
 * allocation sums, and the labels all see one committed state. The unit stages come from the same transaction.
 */
const listCandidatesForSupplierWhere = async (
  db: Prisma.TransactionClient,
  query: QueryPurchaseRmCandidateDTO,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  actor: RequestUser,
  access: ListAccess,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
  const { forecastReader } = access;
  const now = new Date();
  const month = query.month ?? now.getMonth() + 1;
  const year = query.year ?? now.getFullYear();
  const bucket = supplierSqlFor(supplierWhere);
  const readUnitStates = (units: readonly SignOffUnit[]) => computeRecommendationStates(db, units);
  // R36, AC28d: one existence query decides the 403, before any scan (L1-R2-F4).
  if (!forecastReader && !(await existsLegacyOpenWorkOrder(db, bucket, month, year))) throw new ForbiddenError(legacyClosedMessage);

  // BR21, A19: a holder of a forecast key reads the totals of every Work Order of a unit of the new flow that is APPROVED or holds an
  // allocation. Nothing drops or caps these rows. The legacy scan below leaves them out, so they never take one of its pages.
  const scopeIds = forecastReader ? await findTotalsScopeIds(db, bucket, month, year) : [];
  const scopeFlows = await findWorkOrderFlows(db, scopeIds, readUnitStates);
  const recommendationIds = scopeIds.filter((id) => scopeFlows.get(id) === "RECOMMENDATION");
  const recommendationSet = new Set(recommendationIds);
  // Review F1, r2 F4: scope to the bucket, drop fully allocated Work Orders, order, and limit in SQL,
  // so the 500-row cap bounds the ids the database returns.
  // BR24, BR30: the Work Orders of a DRAFT unit are not listed; legacy Work Orders stay. BR27: so does an unfinished legacy unit only.
  const { visibleIds, releasedIds } = await findVisibleOpenWorkOrders(db, bucket, month, year, actor, { readStates: readUnitStates, excludeIds: recommendationIds });
  // R36, AC28d: a token with only old candidate keys reads unfinished legacy units only. With none left it gets 403.
  const allIds = [...visibleIds, ...recommendationIds];
  const rowsRead = allIds.length === 0 ? [] : await db.rMWorkOrder.findMany({
    where: {
      id: { in: allIds },
      // BR4: item Work Orders only; an old RM Work Order (Prodev, Discontinue) is never a candidate (S9a BR1).
      item_id: { not: null },
      item: {
        deleted_at: null,
        suppliers: {
          some: { is_preferred: true, supplier: { deleted_at: null, ...supplierWhere } },
        },
      },
    },
    include: {
      exchange_rate_history: { select: { usd_sell: true, cny_sell: true, eur_sell: true, jpy_sell: true, fetched_at: true } },
      item: {
        select: {
          id: true, sku: true, name: true, type: true,
          unit: { select: { id: true, name: true } },
          suppliers: {
            where: { is_preferred: true, supplier: { ...supplierWhere, deleted_at: null } },
            orderBy: { id: "asc" },
            // DB invariant: one preferred `item_suppliers` row per item (partial unique index).
            take: 1,
            select: { unit_price: true, currency: true, min_buy: true, supplier: { select: { slug: true, name: true, source: true } } },
          },
        },
      },
    },
    // The legacy ids are at most MAX_CANDIDATES; the Work Orders of the new flow have no cap (A19).
    orderBy: [{ item: { name: "asc" } }, { item: { sku: "asc" } }, { id: "asc" }],
  });
  const rows = rowsRead.filter(hasKey("item_id")).filter(hasKey("item"));
  const legacyRows = rows.filter((row) => !recommendationSet.has(row.id));
  const recommendationRows = rows.filter((row) => recommendationSet.has(row.id));
  // Audit #6: a Work Order stays a candidate while it has quantity left, whatever other PO exist.
  // Same batched sum as the server cap, so the remainder is what add-to-draft accepts.
  const allocatedByWorkOrder = legacyRows.length === 0 ? new Map<number, Prisma.Decimal>() : await poService.fetchReservedByWorkOrder(db, legacyRows.map((row) => row.id));
  const remainingOf = (row: (typeof rows)[number]): Prisma.Decimal =>
    Prisma.Decimal.max(0, row.quantity.sub(allocatedByWorkOrder.get(row.id) ?? 0));
  const openLegacy = legacyRows.filter((row) => remainingOf(row).gt(0));
  // A19: the totals of the new flow. A Work Order that is APPROVED counts its quantity as approved and has (quantity − placed) left.
  // A DRAFT Work Order that a revision left with an allocation counts its placed quantity as approved and as allocated, so 0 is left.
  const placedByWorkOrder = await loadAllocatedTotals(db, recommendationRows.map((row) => row.id));
  const totalsOf = (row: (typeof rows)[number]) => {
    const flow = recommendationSet.has(row.id) ? "RECOMMENDATION" as const : "LEGACY" as const;
    if (flow === "LEGACY") return { flow, approved: row.quantity, allocated: allocatedByWorkOrder.get(row.id) ?? new Prisma.Decimal(0), remaining: remainingOf(row) };
    const allocated = Prisma.Decimal.max(0, placedByWorkOrder.get(row.id) ?? 0);
    return row.status === "APPROVED"
      ? { flow, approved: row.quantity, allocated, remaining: Prisma.Decimal.max(0, row.quantity.sub(allocated)) }
      : { flow, approved: allocated, allocated, remaining: new Prisma.Decimal(0) };
  };
  const openLegacyIds = new Set(openLegacy.map((row) => row.id));
  const open = rows.filter((row) => recommendationSet.has(row.id) || openLegacyIds.has(row.id));
  // Audit review F3: BR-1 keeps one Work Order PO per item per month. Add to draft dates the PO in the Work Order
  // month (BR4), so show which active PO of that same month holds the item; the rest goes into that PO.
  // Only a legacy row can still be added to a PO (BR21), so only it shows the active PO.
  const activePoByItem = await findActivePoByItem(db, openLegacy.map((row) => row.item_id), addToPoDefaultDate(workOrderMonthKey(month, year), now));

  // BR21: a correction belongs to the General recommendation; a Prodev or Discontinue row shows none (S9b BR11). A row of the new flow has none.
  const generalOpen = openLegacy.filter((row) => row.source === "GENERAL");
  const corrections = generalOpen.length === 0 ? [] : await db.rMRecommendationCorrection.findMany({
    where: { month, year, item_id: { in: generalOpen.map((row) => row.item_id) } },
  });
  // BR12, BR19: the Prodev bucket names its Projection and member SKUs; one batched read for every row.
  const labels = await loadProdevProjectionLabels(db, open.flatMap((row) => (row.prodev_projection_id === null ? [] : [row.prodev_projection_id])));
  const correctionByItem = new Map(corrections.filter(hasKey("item_id")).map((correction) => [correction.item_id, {
    quantity: correction.quantity?.toNumber() ?? null, reason: correction.reason,
    version: correction.version, updated_by: correction.updated_by, updated_at: correction.updated_at,
  }]));

  return ResponsePurchaseRmCandidateBucketSchema.array().parse(open.flatMap((row) => {
    const preferred = row.item.suppliers[0];
    if (!preferred) return [];
    const totals = totalsOf(row);
    const legacy = totals.flow === "LEGACY";
    const showPrice = access.readsPrice(totals.flow);
    // BR18, BR10: every quantity of a candidate row is in the item unit, so the line factor is 1/1.
    return [{
      item: { id: row.item.id, sku: row.item.sku, name: row.item.name, type: row.item.type },
      item_unit: row.item.unit,
      unit: row.item.unit,
      item_unit_ratio: { n: "1", d: "1" },
      item_unit_qty: row.quantity.toNumber(),
      month: row.month,
      year: row.year,
      approved_qty: totals.approved.toNumber(),
      allocated_qty: totals.allocated.toNumber(),
      work_order_flow: totals.flow,
      work_order_id: row.id,
      work_order_version: row.version,
      work_order_status: row.status,
      work_order_quantity: row.quantity.toNumber(),
      work_order_released: legacy && releasedIds.has(row.id),
      remaining_qty: totals.remaining.toNumber(),
      active_po: legacy ? visibleActivePo(activePoByItem.get(row.item_id), actor) : null,
      work_order_source: workOrderSourceOf(row, labels),
      correction: legacy && row.source === "GENERAL" ? correctionByItem.get(row.item_id) ?? null : null,
      supplier_slug: preferred.supplier.slug,
      supplier_name: preferred.supplier.name,
      source: preferred.supplier.source,
      // S05, L1-R2-F2, L1-R2-F3: null in the four price fields means hidden (the contract is nullable); never a neutral 0 or IDR.
      unit_price: showPrice ? preferred.unit_price.toNumber() : null,
      currency: showPrice ? preferred.currency : null,
      min_buy: showPrice ? preferred.min_buy?.toNumber() ?? null : null,
      locked_rate: showPrice && row.status === "APPROVED" && row.exchange_rate_history && isValidSnapshot(row.exchange_rate_history)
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
 * BR-1 display lookup, item form of `poService.findActivePoByRm`: the reserving Work Order PO that holds each item in the
 * calendar month of `poDate`, one batched query. A MANUAL PO never holds an item (issue #359).
 */
const findActivePoByItem = async (db: Prisma.TransactionClient, itemIds: readonly string[], poDate: Date): Promise<Map<string, poService.ActivePoForRm>> => {
  if (itemIds.length === 0) return new Map();
  const lines = await db.purchaseOrderItem.findMany({
    where: {
      item_id: { in: [...new Set(itemIds)] },
      po: {
        status: { in: [...RESERVING_PO_STATUSES] },
        source: { not: "MANUAL" },
        po_date: {
          gte: new Date(Date.UTC(poDate.getUTCFullYear(), poDate.getUTCMonth(), 1)),
          lt: new Date(Date.UTC(poDate.getUTCFullYear(), poDate.getUTCMonth() + 1, 1)),
        },
      },
    },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
    select: { item_id: true, po: { select: { slug: true, po_number: true, status: true, supplier: { select: { slug: true, is_fragrance: true, source: true } } } } },
  });
  const result = new Map<string, poService.ActivePoForRm>();
  for (const line of lines) {
    if (line.item_id === null || result.has(line.item_id)) continue;
    const { supplier } = line.po;
    result.set(line.item_id, {
      slug: line.po.slug, po_number: line.po.po_number, status: line.po.status, supplier_slug: supplier.slug,
      category: derivePurchaseOrderCategory({ is_fragrance: supplier.is_fragrance, source: supplier.source }),
    });
  }
  return result;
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
  itemId: string,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  lock: "SHARE" | "UPDATE" = "SHARE",
): Promise<{ itemId: string; itemType: ItemType }> => {
  // Work Order writers (approve, correction) lock the item row exclusively, matching Forecast RM: `lockWritableItem`
  // answers 404 for an unknown, trashed, or unplanned item. The read and add paths keep the candidate access denial of
  // the RM key: an unknown or trashed item is 403 like an item outside the route bucket (no existence signal).
  const item = lock === "UPDATE"
    ? await lockWritableItem(tx, itemId)
    : (await tx.$queryRaw<Array<{ id: string; type: ItemType }>>(Prisma.sql`
        SELECT id, type FROM "items" WHERE id = ${itemId} AND deleted_at IS NULL FOR SHARE
      `))[0];
  if (!item) throw new ForbiddenError(forbiddenMessage);

  // BR5: the bucket is the one preferred supplier of the item.
  const preferred = await tx.itemSupplier.findMany({
    where: { item_id: item.id, is_preferred: true, supplier: { deleted_at: null } },
    select: { supplier: { select: { is_fragrance: true, source: true } } },
  });
  if (preferred.length !== 1 || preferred[0]?.supplier.is_fragrance !== supplierWhere.is_fragrance
    || (supplierWhere.source !== undefined && preferred[0].supplier.source !== supplierWhere.source)) {
    throw new ForbiddenError(forbiddenMessage);
  }
  return { itemId: item.id, itemType: item.type };
};

const assertCandidateSupplierScope = async (
  tx: Prisma.TransactionClient,
  itemId: string,
  supplierSlug: string,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  workOrderId: number,
  expectedVersion: number,
  month: number,
  year: number,
): Promise<void> => {
  await assertCandidateScope(tx, itemId, supplierWhere);
  const selected = await tx.itemSupplier.findFirst({
    where: { item_id: itemId, supplier: { slug: supplierSlug, deleted_at: null, ...supplierWhere } },
    select: { id: true },
  });
  if (!selected) throw new ForbiddenError(forbiddenMessage);
  // BR4: the Work Order is an item Work Order of this item; its source is General, Prodev, or Discontinue (S9a BR12, S9b BR11).
  // An old `rm_id` Work Order has no `item_id`, so it never matches (S9a BR1, AC26).
  const workOrders = await tx.$queryRaw<Array<{ id: number; version: number; status: "DRAFT" | "APPROVED"; item_id: string; month: number; year: number }>>(Prisma.sql`
    SELECT id, version, status, item_id, month, year FROM "rm_work_orders"
    WHERE id = ${workOrderId} AND item_id = ${itemId} AND month = ${month} AND year = ${year} FOR UPDATE
  `);
  const workOrder = workOrders[0];
  if (!workOrder || workOrder.status !== "APPROVED") throw new ForbiddenError(forbiddenMessage);
  if (workOrder.version !== expectedVersion) throw new ConflictError("Work Order berubah. Muat ulang Candidates", "STALE_RM_WORK_ORDER");
};

const addCandidateToDraft = async (
  itemId: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actorEmail: string,
  actor: RequestUser,
  supplierWhere: { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" },
  key: DraftRequestKey,
): Promise<ResponsePurchaseOrderDTO> => {
    // The key row commits with the qty change in the draft write transaction, or not at all.
    const hooks: poService.CandidateDraftHooks = {
      assert: (tx) => assertCandidateSupplierScope(tx, itemId, body.supplier_slug, supplierWhere, body.work_order_id, body.expected_work_order_version, body.month, body.year),
      afterWrite: (tx, poId) => storeDraftRequest(tx, key, poId),
    };
    // BR10: the line is in the item unit; the buyer changes the unit by hand later. The item unit is the unit of `qty`.
    const itemUnit = await prisma.item.findUnique({ where: { id: itemId }, select: { unit_id: true } });
    if (!itemUnit) throw new NotFoundError("Item tidak ditemukan");
    // BR8: the draft currency is the link currency of (supplier, item); one PO has one currency.
    const link = await prisma.itemSupplier.findFirst({
      where: { supplier: { slug: body.supplier_slug }, item_id: itemId },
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
      ? (await findMergeDrafts(prisma, itemId, [{ supplier_slug: body.supplier_slug, currency: linkCurrency }], defaultPoDate)).get(body.supplier_slug) ?? null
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
          items: [{ item_id: itemId, unit_id: itemUnit.unit_id, ordered_qty: body.qty, manual_qty: 0, unit_price: body.unit_price,
            allocations: [{ work_order_id: body.work_order_id, allocated_qty: body.qty }] }],
        });
      return ResponsePurchaseOrderSchema.parse(await poService.createDraft(createBody, actor, hooks, actorEmail));
    }

    const detail = await poService.detailForWrite(draft.slug, actor);
    if (detail.currency !== linkCurrency) {
      throw new ConflictError("Mata uang draft berubah; muat ulang lalu coba lagi", "STALE_PURCHASE_ORDER_VERSION");
    }
    const currentItems = detail.items ?? [];
    // BR7, BR10: the candidate goes into the line of this item in the item unit (`qty` is in the item unit); another
    // unit of the same item is a line of its own, so a draft with 3 ROLL takes the candidate as a PCS line.
    const isCandidateLine = (item: (typeof currentItems)[number]): boolean => item.item?.id === itemId && item.unit?.id === itemUnit.unit_id;
    const existing = currentItems.find(isCandidateLine);
    const items: NonNullable<z.output<typeof RequestPurchaseOrderSchema>["items"]> = currentItems.map((item) => {
      // An item draft holds item lines only (`findMergeDrafts` skips a draft with an old line).
      if (!item.item || !item.unit) throw new ConflictError("Draft memuat baris lama; muat ulang lalu coba lagi", "STALE_PURCHASE_ORDER_VERSION");
      const own = isCandidateLine(item);
      return {
        item_slug: item.slug,
        item_id: item.item.id,
        unit_id: item.unit.id,
        ordered_qty: item.ordered_qty + (own ? body.qty : 0),
        manual_qty: item.manual_qty,
        unit_price: item.unit_price,
        expected_delivery_date: item.expected_delivery_date,
        notes: item.notes,
        override_reason: item.override_reason,
        // Replace rewrites every line, so the stored reason goes back in (AC30).
        manual_reason: detail.item_extras?.[item.slug]?.manual_reason ?? null,
        allocations: item.allocations.map((allocation) => ({
          work_order_id: allocation.work_order_id,
          allocated_qty: allocation.allocated_qty + (own && allocation.work_order_id === body.work_order_id ? body.qty : 0),
        })).concat(own && !item.allocations.some((allocation) => allocation.work_order_id === body.work_order_id)
          ? [{ work_order_id: body.work_order_id, allocated_qty: body.qty }]
          : []),
      };
    });
    if (!existing) items.push({ item_id: itemId, unit_id: itemUnit.unit_id, ordered_qty: body.qty, manual_qty: 0, unit_price: body.unit_price, expected_delivery_date: null, notes: null, override_reason: null,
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
