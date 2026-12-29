import { Prisma, type ItemType } from "@prisma/client";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import type { ResponseForecastRmWorkOrderDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RequestRmWorkOrderCorrectionDTO, ResponseRmWorkOrderDTO } from "@erp/shared/forecast/rm/work-order.schema";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { loadSupplierCoverageForItems } from "../../../../../lib/purchase-coverage/coverage.js";
import { generalWorkOrderSql } from "./rm-work-order-source.shared.js";
import { findApproverSnapshot } from "../../internal/sign-off/sign-off.shared.js";
import { APPROVE_GATE, CORRECTION_GATE, assertWorkOrderUnits, type LockedWorkOrderUnits } from "../../internal/sign-off/recommendation-gate.shared.js";
import { resolveChangeRowUnit } from "../../internal/sign-off/recommendation-unit-identity.shared.js";
import { unitKeyOf, unitsOfWorkOrders } from "../../internal/sign-off/recommendation-stage.shared.js";

/**
 * Work Order approval and correction writers shared by Forecast RM and Purchase
 * Candidates. The caller owns the transaction and must already hold the RM row
 * lock, so bucket-scope checks and the write cannot be split.
 *
 * The owner of the Work Order is an old RM (`{ id }`, Purchase and legacy callers) or an item (`{ id, itemType }`, S3b-1
 * BR13). An item owner reads and writes `item_id` rows only; an RM owner reads and writes `rm_id` rows only (BR3).
 */
export type WorkOrderOwner = { id: string; itemType?: ItemType };

const ownerSql = (owner: WorkOrderOwner): Prisma.Sql =>
    owner.itemType ? Prisma.sql`item_id = ${owner.id}` : Prisma.sql`rm_id = ${owner.id}`;

const ownerWhere = (owner: WorkOrderOwner): { rm_id: string } | { item_id: string } =>
    owner.itemType ? { item_id: owner.id } : { rm_id: owner.id };

/** Create data of a change or correction row: the key of the owner, and `item_type` for an item. */
const ownerData = (owner: WorkOrderOwner): { rm_id: string } | { item_id: string; item_type: ItemType } =>
    owner.itemType ? { item_id: owner.id, item_type: owner.itemType } : { rm_id: owner.id };

const correctionKeyOf = (owner: WorkOrderOwner, period: { month: number; year: number }) =>
    owner.itemType
        ? { item_id_month_year: { item_id: owner.id, month: period.month, year: period.year } }
        : { rm_id_month_year: { rm_id: owner.id, month: period.month, year: period.year } };

/** The item lock of a Work Order writer. PO candidates reach it through this file, the ADR 0030 edge E3 (no new S1 edge). */
export { lockWritableItem } from "./rm-write-eligibility.shared.js";

const OLD_RM_REFUSED = "RM lama tidak didukung lagi: pakai item RM (SKU)";

/**
 * An item owner was locked and checked by `lockWritableItem` in the caller's transaction. An old RM owner is refused:
 * after the S12a script every old row has an item (Q22, BR14), so a writer never serves an `rm_id` any more.
 */
const assertOwnerWritable = (owner: WorkOrderOwner): void => {
    if (!owner.itemType) throw new NotFoundError(OLD_RM_REFUSED);
};

export const mapWorkOrder = (row: { id: number; version: number; status: "DRAFT" | "APPROVED"; quantity: { toNumber(): number }; approved_by: string | null; approved_at: Date | null }): ResponseForecastRmWorkOrderDTO => ({
    id: row.id,
    version: row.version,
    status: row.status,
    quantity: row.quantity.toNumber(),
    approved_by: row.approved_by,
    approved_at: row.approved_at,
});

/**
 * The quantity that each WO still holds on PO lines: the sum of (allocated − cancelled) over its allocation rows, in the unit
 * of the item (BR16). A WO without an allocation row is not in the map. One grouped read, whatever the number of WOs (D09).
 */
export const findHeldAllocationQuantities = async (
    tx: Prisma.TransactionClient,
    workOrderIds: readonly number[],
): Promise<Map<number, Prisma.Decimal>> => {
    if (workOrderIds.length === 0) return new Map();
    const rows = await tx.pOWorkOrderAllocation.groupBy({
        by: ["work_order_id"],
        where: { work_order_id: { in: [...workOrderIds] } },
        _sum: { allocated_qty: true, cancelled_qty: true },
    });
    const zero = new Prisma.Decimal(0);
    return new Map(rows.map((row) => [row.work_order_id, (row._sum.allocated_qty ?? zero).minus(row._sum.cancelled_qty ?? zero)]));
};

/**
 * The floor of a WO quantity: the sum of (allocated − cancelled) over the allocations on POs that are not `DRAFT` and not
 * `CANCELLED` (BR16, api.md → WO writers). A Draft allocation leaves the floor, because the approve of the revised unit
 * cuts it (BR12). A WO without such an allocation is not in the map. One grouped read, whatever the number of WOs (D09).
 */
export const findFloorAllocationQuantities = async (
    tx: Prisma.TransactionClient,
    workOrderIds: readonly number[],
): Promise<Map<number, Prisma.Decimal>> => {
    if (workOrderIds.length === 0) return new Map();
    const rows = await tx.pOWorkOrderAllocation.groupBy({
        by: ["work_order_id"],
        where: { work_order_id: { in: [...workOrderIds] }, po_item: { po: { status: { notIn: ["DRAFT", "CANCELLED"] } } } },
        _sum: { allocated_qty: true, cancelled_qty: true },
    });
    const zero = new Prisma.Decimal(0);
    return new Map(rows.map((row) => [row.work_order_id, (row._sum.allocated_qty ?? zero).minus(row._sum.cancelled_qty ?? zero)]));
};

type LinkedAllocationRow = { work_order_id: number; po_item_id: string; po_ref: string };

/**
 * The WOs that a PO links (BR13): an allocation with (allocated − cancelled) > 0 on a PO in `PENDING_APPROVAL`, `ORDERED`, or
 * `PARTIALLY_RECEIVED` whose line has open quantity above 0. Returns the PO numbers per WO (the slug for a PO without a number),
 * sorted. The caller holds the WO rows, so a submit that committed while the writer waited counts (flow.md → WO writers).
 */
export const findLinkedPoNumbers = async (
    tx: Prisma.TransactionClient,
    workOrderIds: readonly number[],
): Promise<Map<number, string[]>> => {
    if (workOrderIds.length === 0) return new Map();
    const rows = await tx.$queryRaw<LinkedAllocationRow[]>(Prisma.sql`
        SELECT a.work_order_id, a.po_item_id, COALESCE(po.po_number, po.slug) AS po_ref
        FROM "po_work_order_allocations" a
        JOIN "purchase_order_items" poi ON poi.id = a.po_item_id
        JOIN "purchase_orders" po ON po.id = poi.po_id
        WHERE a.work_order_id = ANY(${[...workOrderIds]}::int[])
          AND a.allocated_qty - a.cancelled_qty > 0
          AND po.status IN ('PENDING_APPROVAL', 'ORDERED', 'PARTIALLY_RECEIVED')`);
    if (rows.length === 0) return new Map();
    const coverage = await loadSupplierCoverageForItems(tx, [...new Set(rows.map((row) => row.po_item_id))]);
    const openLines = new Set(coverage.filter((line) => line.open_qty.greaterThan(0)).map((line) => line.po_item_id));
    const linked = new Map<number, Set<string>>();
    for (const row of rows) {
        if (!openLines.has(row.po_item_id)) continue;
        linked.set(row.work_order_id, (linked.get(row.work_order_id) ?? new Set<string>()).add(row.po_ref));
    }
    return new Map([...linked].map(([workOrderId, refs]) => [workOrderId, [...refs].sort()]));
};

/** 409 WORK_ORDER_LINKED_TO_PO when a PO links one of the WOs (BR13, AC20); `details.po_numbers` lists the POs. */
export const assertNotLinkedToPo = async (tx: Prisma.TransactionClient, workOrderIds: readonly number[]): Promise<void> =>
    assertNoneLinked(await findLinkedPoNumbers(tx, workOrderIds), workOrderIds);

/** Pure form of `assertNotLinkedToPo` for a writer that read the map under its locks and plans in memory (Discontinue save). */
export const assertNoneLinked = (linked: ReadonlyMap<number, string[]>, workOrderIds: readonly number[]): void => {
    const hits = workOrderIds.flatMap((id) => linked.get(id) ?? []);
    if (hits.length === 0) return;
    const poNumbers = [...new Set(hits)].sort();
    throw new ConflictError(
        `Work Order masih terhubung ke PO ${poNumbers.join(", ")}. Kembalikan PO ke Revisi atau batalkan qty terbukanya dulu.`,
        RECOMMENDATION_APPROVAL_ERROR_CODE.WORK_ORDER_LINKED_TO_PO,
        { po_numbers: poNumbers },
    );
};

/**
 * 422 WORK_ORDER_BELOW_ALLOCATED when `quantity` is below what the WO holds on PO lines (BR16, AC23b). The detail names the
 * field `work_order_quantity`, so the Work Order dialog shows the message at the quantity field (api.md → 422 row).
 */
export const assertNotBelowAllocated = (held: ReadonlyMap<number, Prisma.Decimal>, workOrderId: number, quantity: Prisma.Decimal.Value): void => {
    const heldQuantity = held.get(workOrderId);
    if (!heldQuantity || !heldQuantity.gt(quantity)) return;
    const message = `Qty tidak boleh di bawah qty yang sudah dialokasikan (${heldQuantity.toString()})`;
    throw new ValidationError(message, [{ code: "custom", path: ["work_order_quantity"], message }], 422, RECOMMENDATION_APPROVAL_ERROR_CODE.WORK_ORDER_BELOW_ALLOCATED);
};

/**
 * The compatible lock of a planning group move (flow.md → WO writer guards): after the item row lock the writer reads the unit
 * of each locked ref again. A group that changed since the unit lock means a unit that this writer did not lock, so it rolls
 * back with 409 RECOMMENDATION_LOCK_SET_CHANGED and the client repeats the action (AB15).
 */
export const assertPlanningGroupUnchanged = async (tx: Prisma.TransactionClient, locked: LockedWorkOrderUnits): Promise<void> => {
    const current = await unitsOfWorkOrders(tx, locked.refs);
    const keyOrNull = (unit: (typeof current)[number]): string | null => (unit ? unitKeyOf(unit) : null);
    if (current.some((unit, index) => keyOrNull(unit) !== keyOrNull(locked.units[index] ?? null))) {
        throw new ConflictError("Rekomendasi berubah. Muat ulang, lalu coba lagi.", RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LOCK_SET_CHANGED);
    }
};

/** A snapshot usable for locking: every rate positive (JPY present). Mirrors the migration backfill predicate. */
export const VALID_SNAPSHOT_WHERE = {
    usd_sell: { gt: 0 }, cny_sell: { gt: 0 }, eur_sell: { gt: 0 }, jpy_sell: { gt: 0 },
} satisfies Prisma.ExchangeRateHistoryWhereInput;

/**
 * A finalized RM period is frozen: its Work Order cannot be created, changed, approved, or reset.
 * `FOR SHARE` keeps the period from being finalized while the Work Order write runs.
 */
export const assertWorkOrderPeriodOpen = async (
    tx: Prisma.TransactionClient,
    owner: string | WorkOrderOwner,
    month: number,
    year: number,
): Promise<void> => {
    const [forecast] = await tx.$queryRaw<Array<{ status: string }>>(Prisma.sql`
        SELECT status FROM rm_forecasts
        WHERE ${ownerSql(typeof owner === "string" ? { id: owner } : owner)} AND month = ${month} AND year = ${year}
        FOR SHARE
    `);
    if (forecast?.status === "FINALIZED") {
        throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`, "RM_PERIOD_FINALIZED");
    }
};

/**
 * Batch form of `assertWorkOrderPeriodOpen` for bulk approval: locks the period rows `FOR SHARE` in
 * `rm_id` order (the order of the finalize and reopen writers) and returns the finalized ones.
 */
export const lockFinalizedWorkOrderPeriods = async (
    tx: Prisma.TransactionClient,
    periods: ReadonlyArray<{ rmId: string; month: number; year: number }>,
): Promise<Set<string>> => {
    if (periods.length === 0) return new Set();
    const rows = await tx.$queryRaw<Array<{ rm_id: string; month: number; year: number; status: string }>>(Prisma.sql`
        SELECT f.rm_id, f.month, f.year, f.status FROM rm_forecasts f
        JOIN unnest(${periods.map((period) => period.rmId)}::text[], ${periods.map((period) => period.month)}::int[], ${periods.map((period) => period.year)}::int[])
          AS p(rm_id, month, year) ON f.rm_id = p.rm_id AND f.month = p.month AND f.year = p.year
        ORDER BY f.rm_id
        FOR SHARE OF f
    `);
    return new Set(rows.filter((row) => row.status === "FINALIZED").map((row) => workOrderPeriodKey(row.rm_id, row.month, row.year)));
};
export const workOrderPeriodKey = (rmId: string, month: number, year: number): string => `${rmId}:${year}:${month}`;

/**
 * Item form of `lockFinalizedWorkOrderPeriods` (N1, S9b): locks the forecast period rows of the items `FOR SHARE` in
 * `item_id` order and returns the finalized ones, keyed like `workOrderPeriodKey(itemId, month, year)`. The Discontinue
 * save uses it. The copy in `purchase/po/candidates/candidates.bulk-approve.shared.ts` stays until S9a T15 switches that caller.
 */
export const lockFinalizedItemPeriods = async (
    tx: Prisma.TransactionClient,
    periods: ReadonlyArray<{ itemId: string; month: number; year: number }>,
): Promise<Set<string>> => {
    if (periods.length === 0) return new Set();
    const rows = await tx.$queryRaw<Array<{ item_id: string; month: number; year: number; status: string }>>(Prisma.sql`
        SELECT f.item_id, f.month, f.year, f.status FROM rm_forecasts f
        JOIN unnest(${periods.map((period) => period.itemId)}::text[], ${periods.map((period) => period.month)}::int[], ${periods.map((period) => period.year)}::int[])
          AS p(item_id, month, year) ON f.item_id = p.item_id AND f.month = p.month AND f.year = p.year
        ORDER BY f.item_id
        FOR SHARE OF f
    `);
    return new Set(rows.filter((row) => row.status === "FINALIZED").map((row) => workOrderPeriodKey(row.item_id, row.month, row.year)));
};

/** The exchange-rate snapshot an approval locks: the latest valid one, or null. */
export const findApprovalRateSnapshot = (tx: Prisma.TransactionClient): Promise<{ id: string; fetched_at: Date } | null> =>
    tx.exchangeRateHistory.findFirst({
        where: VALID_SNAPSHOT_WHERE,
        orderBy: { fetched_at: "desc" },
        select: { id: true, fetched_at: true },
    });

export type WorkOrderApproveInput = { month: number; year: number; work_order_id: number; expected_version: number };

export const approveWorkOrderWithClient = async (
    tx: Prisma.TransactionClient,
    rm: WorkOrderOwner,
    body: WorkOrderApproveInput,
    actorEmail: string,
    locked: LockedWorkOrderUnits | null,
): Promise<ResponseForecastRmWorkOrderDTO> => {
    {
        assertOwnerWritable(rm);
        await assertWorkOrderPeriodOpen(tx, rm, body.month, body.year);
        // Lock by id and RM: General and Prodev Work Orders share an RM and period (BR10). The period stays in the
        // key, so the finalized check above reads the period of the row that changes.
        const rows = await tx.$queryRaw<Array<{ id: number; version: number; quantity: Prisma.Decimal; status: "DRAFT" | "APPROVED"; approved_by: string | null; approved_at: Date | null; prodev_projection_id: string | null; source: "GENERAL" | "PRODEV" | "DISCONTINUE"; created_by: string | null; updated_by: string | null }>>(Prisma.sql`
          SELECT id, version, quantity, status, approved_by, approved_at, prodev_projection_id, source::text AS source, created_by, updated_by FROM "rm_work_orders"
          WHERE id = ${body.work_order_id} AND ${ownerSql(rm)} AND month = ${body.month} AND year = ${body.year} FOR UPDATE
        `);
        const current = rows[0];
        if (!current) throw new NotFoundError("Workorder tidak ditemukan");
        // BR25: only a DIAJUKAN unit approves; a legacy WO passes (BR30). The caller took the unit lock before the RM lock.
        if (locked) await assertWorkOrderUnits(tx, locked.refs, locked.units, APPROVE_GATE, { skipLegacy: true });
        if (current.version !== body.expected_version) throw new ConflictError("Work Order berubah. Muat ulang sebelum approve", "STALE_RM_WORK_ORDER");
        // BR21, S14: Prodev creates, Purchasing decides. The creator and the last updater never approve a Prodev source.
        if (current.prodev_projection_id !== null && (current.created_by === actorEmail || current.updated_by === actorEmail)) {
            throw new ForbiddenError("Work Order Prodev tidak boleh disetujui oleh pembuat atau pengubah terakhirnya", "SELF_APPROVAL");
        }
        if (current.status !== "DRAFT") throw new BadRequestError("Work Order harus DRAFT untuk di-approve");
        // Lock the exchange-rate snapshot in force now; estimates for this Work
        // Order must not drift with later daily rates. Null when no valid snapshot exists.
        const snapshot = await findApprovalRateSnapshot(tx);
        // BR11: the approver name and the id of the active signature row at this time (null without a signature).
        const approver = await findApproverSnapshot(tx, actorEmail);
        const updated = await tx.rMWorkOrder.update({ where: { id: current.id }, data: {
            status: "APPROVED", approved_by: actorEmail, approved_at: new Date(),
            approved_by_name: approver.name, approved_signature_id: approver.signatureId,
            exchange_rate_history_id: snapshot?.id ?? null,
            version: { increment: 1 }, updated_by: actorEmail,
        } });
        // A29: the row carries the unit that holds the WO now. The approve reaches a General, a Prodev, or a Discontinue WO.
        const unitIdentity = await resolveChangeRowUnit(tx, current.source === "PRODEV" && current.prodev_projection_id
            ? { source: "PRODEV", itemId: rm.id, projectionId: current.prodev_projection_id, month: body.month, year: body.year }
            : { source: current.source === "DISCONTINUE" ? "DISCONTINUE" : "GENERAL", itemId: rm.id, month: body.month, year: body.year });
        await tx.rMWorkOrderChange.create({ data: {
            ...ownerData(rm), ...unitIdentity, month: body.month, year: body.year, work_order_id: current.id,
            type: "APPROVED", before: { quantity: current.quantity.toNumber(), status: current.status, version: current.version },
            after: {
                quantity: updated.quantity.toNumber(), status: updated.status, version: updated.version,
                approved_by: actorEmail, approved_at: updated.approved_at?.toISOString() ?? null,
                approved_signature_id: approver.signatureId,
                exchange_rate_history_id: snapshot?.id ?? null,
                exchange_rate_fetched_at: snapshot?.fetched_at.toISOString() ?? null,
            }, created_by: actorEmail,
        } });
        return mapWorkOrder(updated);
    }
};

/**
 * Locks the period's Work Order so a correction write cannot interleave with
 * approval; corrections only exist for a DRAFT Work Order.
 */
/**
 * A correction is allowed while the period has no Work Order or a DRAFT one; an APPROVED Work Order
 * closes the correction step. Callers hold the RM row lock, which Work Order writers also take, so a
 * Work Order cannot appear or be approved between this check and the correction write.
 */
const lockCorrectableWorkOrder = async (
  tx: Prisma.TransactionClient,
  rm: WorkOrderOwner,
  period: { month: number; year: number },
): Promise<void> => {
  const rows = await tx.$queryRaw<Array<{ status: "DRAFT" | "APPROVED" }>>(Prisma.sql`
    SELECT status FROM "rm_work_orders"
    WHERE ${ownerSql(rm)} AND month = ${period.month} AND year = ${period.year} AND ${generalWorkOrderSql()} FOR UPDATE
  `);
  const current = rows[0];
  if (current && current.status !== "DRAFT") throw new BadRequestError("Work Order harus DRAFT untuk mengubah usulan koreksi");
};

const versionOf = (value: Prisma.JsonValue | null): number => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return 0;
  const version = value.version;
  return typeof version === "number" && Number.isInteger(version) && version > 0 ? version : 0;
};

/**
 * Version a recreated proposal continues from. The row is hard-deleted, so the
 * last version lives only in history; a stale `expected_version` from before
 * the delete must keep failing after recreation. The highest version across
 * every correction history row is used, not the newest row: `created_at` is a
 * millisecond transaction-start timestamp, so it can tie or invert write order.
 */
const lastCorrectionVersion = async (
  tx: Prisma.TransactionClient,
  rm: WorkOrderOwner,
  period: { month: number; year: number },
): Promise<number> => {
  const rows = await tx.rMWorkOrderChange.findMany({
    where: { ...ownerWhere(rm), month: period.month, year: period.year, type: { in: ["CORRECTION_UPDATED", "CORRECTION_CLEARED"] } },
    select: { before: true, after: true },
  });
  return rows.reduce((max, row) => Math.max(max, versionOf(row.before), versionOf(row.after)), 0);
};

export const saveCorrectionWithClient = async (
  tx: Prisma.TransactionClient,
  rm: WorkOrderOwner,
  body: RequestRmWorkOrderCorrectionDTO,
  actorEmail: string,
  locked: LockedWorkOrderUnits | null,
): Promise<ResponseRmWorkOrderDTO["correction"]> => {
  assertOwnerWritable(rm);
  // BR29, A7: a correction is a proposal while DIAJUKAN; DRAFT is 422, DIRILIS is 409.
  if (locked) await assertWorkOrderUnits(tx, locked.refs, locked.units, CORRECTION_GATE);
  await lockCorrectableWorkOrder(tx, rm, body);
  const current = await tx.rMRecommendationCorrection.findUnique({
    where: correctionKeyOf(rm, body),
  });
  const version = current?.version ?? 0;
  if (version !== body.expected_version) {
    throw new ConflictError("Correction berubah. Muat ulang sebelum menyimpan", "STALE_RM_CORRECTION");
  }
  if ((current?.quantity?.toString() ?? null) === (body.quantity?.toString() ?? null)
    && (current?.reason ?? null) === (body.reason ?? null)) {
    return current ? {
      quantity: current.quantity?.toNumber() ?? null, reason: current.reason,
      version: current.version, updated_by: current.updated_by, updated_at: current.updated_at,
    } : null;
  }

  const nextVersion = (current ? version : await lastCorrectionVersion(tx, rm, body)) + 1;
  const correction = current
    ? await tx.rMRecommendationCorrection.update({
        where: { id: current.id },
        data: { quantity: body.quantity, reason: body.reason ?? null, version: nextVersion, updated_by: actorEmail },
      })
    : await tx.rMRecommendationCorrection.create({
        data: { ...ownerData(rm), month: body.month, year: body.year, quantity: body.quantity,
          reason: body.reason ?? null, version: nextVersion, created_by: actorEmail, updated_by: actorEmail },
      });
  const type = body.quantity === null ? "CORRECTION_CLEARED" : "CORRECTION_UPDATED";
  // A29: a correction can exist before its WO, so the identity comes from the item and the period, never from a WO id.
  const unitIdentity = await resolveChangeRowUnit(tx, { source: "GENERAL", itemId: rm.id, month: body.month, year: body.year });
  await tx.rMWorkOrderChange.create({
    data: {
      ...ownerData(rm), ...unitIdentity, month: body.month, year: body.year, type,
      before: current ? { quantity: current.quantity?.toNumber() ?? null, reason: current.reason, version: current.version } : Prisma.JsonNull,
      after: { quantity: correction.quantity?.toNumber() ?? null, reason: correction.reason, version: correction.version },
      reason: body.reason ?? null, created_by: actorEmail,
    },
  });
  return {
    quantity: correction.quantity?.toNumber() ?? null, reason: correction.reason,
    version: correction.version, updated_by: correction.updated_by, updated_at: correction.updated_at,
  };
};

/**
 * Hard-deletes the proposal row and records CORRECTION_CLEARED with
 * `after.deleted`; the next proposal continues the version sequence from history.
 */
export const deleteCorrectionWithClient = async (
  tx: Prisma.TransactionClient,
  rm: WorkOrderOwner,
  body: { month: number; year: number; expected_version: number },
  actorEmail: string,
  locked: LockedWorkOrderUnits | null,
): Promise<void> => {
  assertOwnerWritable(rm);
  if (locked) await assertWorkOrderUnits(tx, locked.refs, locked.units, CORRECTION_GATE);
  await lockCorrectableWorkOrder(tx, rm, body);
  const current = await tx.rMRecommendationCorrection.findUnique({
    where: correctionKeyOf(rm, body),
  });
  if (!current) throw new NotFoundError("Usulan koreksi tidak ditemukan");
  if (current.version !== body.expected_version) {
    throw new ConflictError("Correction berubah. Muat ulang sebelum menghapus", "STALE_RM_CORRECTION");
  }
  await tx.rMRecommendationCorrection.delete({ where: { id: current.id } });
  const unitIdentity = await resolveChangeRowUnit(tx, { source: "GENERAL", itemId: rm.id, month: body.month, year: body.year });
  await tx.rMWorkOrderChange.create({
    data: {
      ...ownerData(rm), ...unitIdentity, month: body.month, year: body.year, type: "CORRECTION_CLEARED",
      before: { quantity: current.quantity?.toNumber() ?? null, reason: current.reason, version: current.version },
      after: { quantity: null, reason: null, version: 0, deleted: true },
      reason: null, created_by: actorEmail,
    },
  });
};
