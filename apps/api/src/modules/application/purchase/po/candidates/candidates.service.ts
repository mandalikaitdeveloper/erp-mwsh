import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma, { advisoryLockPrisma } from "../../../../../config/prisma.js";
import { ConflictError, ForbiddenError } from "../../../../../lib/errors.js";
import { RequestPurchaseOrderSchema, ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { z } from "zod";
import type {
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateApproveDTO,
  RequestPurchaseRmCandidateCorrectionDeleteDTO,
  RequestPurchaseRmCandidateCorrectionDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
  ResponsePurchaseRmCandidateBucketDTO,
  ResponsePurchaseRmCandidateCorrectionDeleteDTO,
  ResponsePurchaseRmCandidateCorrectionDTO,
  ResponsePurchaseRmCandidateWorkOrderDTO,
} from "./candidates.schema.js";
import { ResponsePurchaseRmCandidateBucketSchema, ResponsePurchaseRmCandidateWorkOrderSchema } from "./candidates.schema.js";
import * as poService from "../po.service.js";
import { assertPurchaseOrderPermission, purchaseOrderCategoriesForAction } from "../../internal/purchase-order.shared.js";
import { approveWorkOrderWithClient, deleteCorrectionWithClient, saveCorrectionWithClient } from "../../../forecast/rm/internal/rm-work-order.shared.js";

import type { RequestUser } from "../../../../../types/index.js";
import { findMergeDrafts, listSuppliersForRmWithClient } from "../suppliers/suppliers.service.js";
import type { ResponsePurchaseRmSupplierCompareDTO } from "../suppliers/suppliers.schema.js";

const MAX_CANDIDATES = 500; // ponytail: fixed capacity; add pagination when a single bucket can exceed one selection view.

type SnapshotRow = { usd_sell: Prisma.Decimal; cny_sell: Prisma.Decimal; eur_sell: Prisma.Decimal; jpy_sell: Prisma.Decimal | null; fetched_at: Date };
// Mirrors VALID_SNAPSHOT_WHERE (rm-work-order.shared.ts) for rows locked before the predicate existed.
const isValidSnapshot = (s: SnapshotRow): s is SnapshotRow & { jpy_sell: Prisma.Decimal } =>
  s.jpy_sell !== null && s.usd_sell.gt(0) && s.cny_sell.gt(0) && s.eur_sell.gt(0) && s.jpy_sell.gt(0);
const DRAFT_LOCK_NAMESPACE = "purchase:po:candidate-draft";
const DRAFT_KEY_LOCK_NAMESPACE = "purchase:po:candidate-draft-key";
const forbiddenMessage = "Candidate access is not permitted";

type CandidateCategory = "FRAGRANCE" | "LOCAL" | "IMPORT";

const assertCategoryPermission = (
  category: CandidateCategory,
  action: "read" | "write" | "candidate-approve" | "candidate-correction",
  actor: RequestUser,
): void => assertPurchaseOrderPermission(actor, {
  is_fragrance: category === "FRAGRANCE",
  source: category === "IMPORT" ? "IMPORT" : "LOCAL",
}, action);

const supplierWhereFor = (category: CandidateCategory): { is_fragrance: boolean; source?: "LOCAL" | "IMPORT" } => {
  switch (category) {
    case "FRAGRANCE": return { is_fragrance: true };
    case "LOCAL": return { is_fragrance: false, source: "LOCAL" };
    case "IMPORT": return { is_fragrance: false, source: "IMPORT" };
  }
};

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
  return createHash("sha256").update(JSON.stringify({ rm_slug: rmSlug, ...payload })).digest("hex");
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
  return withSupplierDraftLock(body.supplier_slug, `${key.scope}:${key.key}`, async () => {
    const replay = await findDraftRequest(key);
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

type DraftRequestKey = { scope: string; key: string; hash: string };

// Returns the PO of an earlier request with this key; another payload under the same key is 409.
const findDraftRequest = async (key: DraftRequestKey): Promise<{ slug: string; supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" } } | null> => {
  const row = await prisma.purchaseCandidateDraftRequest.findUnique({
    where: { idempotency_scope_idempotency_key: { idempotency_scope: key.scope, idempotency_key: key.key } },
    select: { request_hash: true, po: { select: { slug: true, supplier: { select: { is_fragrance: true, source: true } } } } },
  });
  if (!row) return null;
  if (row.request_hash !== key.hash) throw new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT");
  return row.po;
};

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
    const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhereFor(category), "UPDATE");
    const approved = await approveWorkOrderWithClient(tx, { id: rmId }, body, actorEmail);
    return ResponsePurchaseRmCandidateWorkOrderSchema.parse(approved);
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
    const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhereFor(category), "UPDATE");
    return saveCorrectionWithClient(tx, { id: rmId }, body, actorEmail);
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
    const { rmId } = await assertCandidateScope(tx, rmSlug, supplierWhereFor(category), "UPDATE");
    await deleteCorrectionWithClient(tx, { id: rmId }, body, actorEmail);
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
  const bucket = supplierSqlFor(supplierWhere);
  const openWorkOrders = await prisma.$queryRaw<Array<{ id: number }>>(Prisma.sql`
    SELECT wo.id FROM "rm_work_orders" wo
    JOIN "raw_materials" rm ON rm.id = wo.rm_id AND rm.deleted_at IS NULL
    WHERE wo.month = ${month} AND wo.year = ${year} AND wo.status IN ('DRAFT', 'APPROVED')
      AND EXISTS (
        SELECT 1 FROM "supplier_materials" sm JOIN "suppliers" s ON s.id = sm.supplier_id
        WHERE sm.raw_material_id = wo.rm_id AND sm.is_preferred = true AND s.deleted_at IS NULL
          AND s.is_fragrance = ${bucket.isFragrance} ${bucket.source === null ? Prisma.empty : Prisma.sql`AND s.source = ${bucket.source}::"SupplierSource"`}
      )
      AND wo.quantity > COALESCE((
        SELECT SUM(a.allocated_qty - a.cancelled_qty)
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = wo.id AND po.status <> 'CANCELLED'
      ), 0)
    ORDER BY rm.name ASC, rm.slug ASC, wo.id ASC
    LIMIT ${MAX_CANDIDATES}
  `);
  const rows = openWorkOrders.length === 0 ? [] : await prisma.rMWorkOrder.findMany({
    where: {
      id: { in: openWorkOrders.map((row) => row.id) },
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
            select: { unit_price: true, min_buy: true, supplier: { select: { slug: true, name: true, source: true, currency: true } } },
          },
        },
      },
    },
    orderBy: [{ rm: { name: "asc" } }, { rm: { slug: "asc" } }, { id: "asc" }],
    take: MAX_CANDIDATES,
  });
  // Audit #6: a Work Order stays a candidate while it has quantity left, whatever other PO exist.
  // Same batched sum as the server cap, so the remainder is what add-to-draft accepts.
  const allocatedByWorkOrder = rows.length === 0 ? new Map<number, Prisma.Decimal>() : await poService.fetchReservedByWorkOrder(prisma, rows.map((row) => row.id));
  const remainingOf = (row: (typeof rows)[number]): Prisma.Decimal =>
    Prisma.Decimal.max(0, row.quantity.sub(allocatedByWorkOrder.get(row.id) ?? 0));
  const open = rows.filter((row) => remainingOf(row).gt(0));
  // Audit review F3: BR-1 keeps one Work Order PO per RM per month. Add to draft dates the PO today,
  // so show which active PO of this month holds the RM; the rest goes into that PO.
  const activePoByRm = await poService.findActivePoByRm(prisma, open.map((row) => row.rm_id), now);

  const corrections = open.length === 0 ? [] : await prisma.rMRecommendationCorrection.findMany({
    where: { month, year, rm_id: { in: open.map((row) => row.rm_id) } },
  });
  const correctionByRm = new Map(corrections.map((correction) => [correction.rm_id, {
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
      remaining_qty: remainingOf(row).toNumber(),
      active_po: visibleActivePo(activePoByRm.get(row.rm_id), actor),
      correction: correctionByRm.get(row.rm_id) ?? null,
      supplier_slug: preferred.supplier.slug,
      supplier_name: preferred.supplier.name,
      source: preferred.supplier.source,
      unit_price: preferred.unit_price.toNumber(),
      currency: preferred.supplier.currency,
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

const mapCandidateAdvisoryLockError = (error: unknown): never => {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError
    && error.code === "P2028"
    && typeof error.meta?.timeout === "number"
    && typeof error.meta?.timeTaken === "number"
    && error.meta.timeTaken > error.meta.timeout
  ) {
    throw new ConflictError(
      "Candidate draft sedang diproses; coba lagi",
      "PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT",
    );
  }
  throw error;
};

const withSupplierDraftLock = async <T>(supplierSlug: string, requestKey: string, action: () => Promise<T>): Promise<T> => {
  try {
    return await advisoryLockPrisma.$transaction(async (lockTx) => {
      // Lock order: request key, then supplier (see addToDraft).
      await lockTx.$queryRaw<Array<{ lock_acquired: string }>>(Prisma.sql`
        SELECT pg_advisory_xact_lock(
          hashtext(${DRAFT_KEY_LOCK_NAMESPACE}),
          hashtext(${requestKey})
        )::text AS lock_acquired
      `);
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
    return mapCandidateAdvisoryLockError(error);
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
      afterWrite: async (tx, poId) => {
        await tx.purchaseCandidateDraftRequest.create({ data: { idempotency_scope: key.scope, idempotency_key: key.key, request_hash: key.hash, po_id: poId } });
      },
    };
    const supplier = await prisma.supplier.findUnique({ where: { slug: body.supplier_slug }, select: { slug: true, currency: true } });
    // D4 (2026-10-23): a merge keeps the draft rate; the entered rate applies only to a new draft.
    const draft = supplier ? (await findMergeDrafts(prisma, rmSlug, [supplier.slug])).get(supplier.slug) ?? null : null;
    const supplierCurrency = supplier?.currency;
    const exchangeFields = body.currency === "IDR"
      ? {}
      : { exchange_rate: body.exchange_rate, exchange_rate_date: new Date(body.exchange_rate_date) };

    if (!draft) {
      const createBody = RequestPurchaseOrderSchema.pick({ supplier_slug: true, po_date: true, expected_delivery_date: true, exchange_rate: true, exchange_rate_date: true, notes: true, items: true, charges: true, payment_terms: true })
        .required({ supplier_slug: true, po_date: true, items: true }).parse({
          supplier_slug: body.supplier_slug,
          po_date: new Date(),
          ...exchangeFields,
          items: [{ rm_slug: rmSlug, ordered_qty: body.qty, manual_qty: 0, unit_price: body.unit_price,
            allocations: [{ work_order_id: body.work_order_id, allocated_qty: body.qty }] }],
        });
      return ResponsePurchaseOrderSchema.parse(await poService.createDraft(createBody, actor, hooks, actorEmail));
    }

    const detail = await poService.detailForWrite(draft.slug, actor);
    if (detail.currency !== supplierCurrency) {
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
      allocations: item.allocations.map((allocation) => ({
        work_order_id: allocation.work_order_id,
        allocated_qty: allocation.allocated_qty + (item.rm.slug === rmSlug && allocation.work_order_id === body.work_order_id ? body.qty : 0),
      })).concat(item.rm.slug === rmSlug && !item.allocations.some((allocation) => allocation.work_order_id === body.work_order_id)
        ? [{ work_order_id: body.work_order_id, allocated_qty: body.qty }]
        : []),
    }));
    if (!existing) items.push({ rm_slug: rmSlug, ordered_qty: body.qty, manual_qty: 0, unit_price: body.unit_price, expected_delivery_date: null, notes: null, override_reason: null,
      allocations: [{ work_order_id: body.work_order_id, allocated_qty: body.qty }] });

    const replaceBody = RequestPurchaseOrderSchema.pick({ supplier_slug: true, po_date: true, expected_delivery_date: true, exchange_rate: true, exchange_rate_date: true, notes: true, expected_version: true, charges: true, payment_terms: true, items: true })
      .required({ supplier_slug: true, po_date: true, expected_version: true, items: true }).parse({
        supplier_slug: detail.supplier.slug,
        po_date: detail.po_date,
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
