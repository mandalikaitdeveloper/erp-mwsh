import { Prisma } from "@prisma/client";
import type { PurchaseTrackingProductionStageDTO } from "@erp/shared/enums";
import { PURCHASE_TRACKING_ERROR_CODE } from "@erp/shared/purchase/tracking/tracking.schema";
import { ValidationError } from "../../../../../lib/errors.js";

// Rules of the supplier production batches (production batches plan, PB-BR1 to PB-BR12). Pure functions take plain facts;
// `recomputeItemSummary` writes the item level production row inside the caller's transaction. The item level row stays as
// the summary of the batches, so every reader of production keeps working (data.md → Approach A).

const ZERO = new Prisma.Decimal(0);

/** PB-BR9: WAITING without days, IN_PRODUCTION with days, READY_TO_SHIP when the batch is finished. */
export const deriveBatchStage = (input: { days: number | null; finished: boolean }): PurchaseTrackingProductionStageDTO =>
    input.finished ? "READY_TO_SHIP" : input.days === null ? "WAITING" : "IN_PRODUCTION";

export type BatchFacts = {
    batch_no: number;
    quantity: Prisma.Decimal;
    stage: PurchaseTrackingProductionStageDTO;
    planned_start_date: Date | null;
    planned_finish_date: Date | null;
    actual_start_date: Date | null;
    actual_finish_date: Date | null;
    production_days: number | null;
    check_required: boolean;
    blocker_note: string | null;
};

const fieldRefused = (path: string, message: string): ValidationError =>
    new ValidationError("Validasi gagal", [{ code: "custom", path: [path], message }], 422);

/** PB-BR2: the batches of one item add up to at most the net ordered quantity. `others` excludes the batch being written. */
export const assertBatchTotal = (input: { others: Prisma.Decimal; quantity: Prisma.Decimal; net: Prisma.Decimal }): void => {
    if (input.others.plus(input.quantity).greaterThan(input.net)) throw fieldRefused("quantity", "Total batch melebihi jumlah pesanan.");
};

/**
 * PB-BR3: what an item may ship by its batches. The arrival room of BR31 (`room`, which already counts what was shipped, arrived,
 * and received) minus the quantity that is not finished yet (`net` minus `finished`, an unallocated remainder included), never
 * below 0. A follow-up shipment for a QC shortage keeps working: with every batch finished the held back quantity is 0.
 */
export const shippableByBatches = (input: { room: Prisma.Decimal; net: Prisma.Decimal; finished: Prisma.Decimal }): Prisma.Decimal => {
    const unfinished = input.net.minus(input.finished);
    const held = unfinished.isNegative() ? ZERO : unfinished;
    const left = input.room.minus(held);
    return left.isNegative() ? ZERO : left;
};

/**
 * PB-BR7 (user rule 2026-12-14): a shipment does not choose a batch, so the quantity that left production (`shipped`: net minus
 * the BR31 room) fills the finished batches in batch number order. A finished batch that holds any of it is in delivery.
 * An unfinished batch is never in delivery.
 */
export const batchNosInDelivery = (
    batches: readonly Pick<BatchFacts, "batch_no" | "quantity" | "actual_finish_date">[],
    shipped: Prisma.Decimal,
): ReadonlySet<number> => {
    const locked = new Set<number>();
    let left = shipped;
    for (const batch of [...batches].filter((row) => row.actual_finish_date !== null).sort((a, b) => a.batch_no - b.batch_no)) {
        if (!left.greaterThan(ZERO)) break;
        locked.add(batch.batch_no);
        left = left.minus(batch.quantity);
    }
    return locked;
};

/** PB-BR7: a batch in delivery refuses every change of its production: days, quantity, note, and Batalkan Selesai. */
export const assertBatchNotInDelivery = (batchNo: number, inDelivery: ReadonlySet<number>): void => {
    if (inDelivery.has(batchNo)) {
        const message = "Batch ini sudah masuk pengiriman. Produksinya tidak dapat diubah atau dibatalkan.";
        throw new ValidationError(message, [{ code: "custom", path: ["finished"], message }], 422, PURCHASE_TRACKING_ERROR_CODE.QUANTITY_ALREADY_SHIPPED);
    }
};

export type ItemSummary = {
    stage: PurchaseTrackingProductionStageDTO;
    planned_start_date: Date | null;
    planned_finish_date: Date | null;
    actual_start_date: Date | null;
    actual_finish_date: Date | null;
    production_days: number | null;
    check_required: boolean;
    blocker_note: string | null;
};
export type ItemBatchTotals = { finished_qty: Prisma.Decimal; allocated_qty: Prisma.Decimal; unallocated_qty: Prisma.Decimal; summary: ItemSummary | null };

const earliest = (dates: Array<Date | null>): Date | null => {
    const present = dates.filter((value): value is Date => value !== null);
    return present.length === 0 ? null : new Date(Math.min(...present.map((value) => value.getTime())));
};
const latest = (dates: Array<Date | null>): Date | null => {
    const present = dates.filter((value): value is Date => value !== null);
    return present.length === 0 ? null : new Date(Math.max(...present.map((value) => value.getTime())));
};

/**
 * PB-BR5: the item level summary of its batches. Start is the earliest start, ETA the latest ETA, and the ATA the latest ATA
 * only when the finished quantity equals the net quantity. Days stay only for a single batch (the finish rule of the CHECK
 * needs one start). The stage is READY_TO_SHIP when everything is finished, IN_PRODUCTION when any batch has days or a start,
 * else WAITING. With no batch there is no summary.
 */
export const summarizeBatches = (batches: readonly BatchFacts[], net: Prisma.Decimal): ItemBatchTotals => {
    const allocated = batches.reduce((sum, row) => sum.plus(row.quantity), ZERO);
    const finished = batches.reduce((sum, row) => (row.actual_finish_date === null ? sum : sum.plus(row.quantity)), ZERO);
    const unallocated = net.minus(allocated).isNegative() ? ZERO : net.minus(allocated);
    if (batches.length === 0) return { finished_qty: ZERO, allocated_qty: ZERO, unallocated_qty: net, summary: null };

    const allFinished = net.greaterThan(ZERO) && finished.greaterThanOrEqualTo(net);
    const started = batches.some((row) => row.production_days !== null || row.planned_start_date !== null || row.actual_start_date !== null);
    const noted = [...batches].sort((a, b) => b.batch_no - a.batch_no).find((row) => row.blocker_note !== null);
    return {
        finished_qty: finished,
        allocated_qty: allocated,
        unallocated_qty: unallocated,
        summary: {
            // One batch of the whole net quantity (every migrated row, and the legacy production PUT) keeps its own stage.
            stage: batches.length === 1 && allocated.equals(net) ? batches[0]!.stage : allFinished ? "READY_TO_SHIP" : started ? "IN_PRODUCTION" : "WAITING",
            planned_start_date: earliest(batches.map((row) => row.planned_start_date)),
            planned_finish_date: latest(batches.map((row) => row.planned_finish_date)),
            actual_start_date: earliest(batches.map((row) => row.actual_start_date)),
            actual_finish_date: allFinished ? latest(batches.map((row) => row.actual_finish_date)) : null,
            production_days: batches.length === 1 ? batches[0]!.production_days : null,
            check_required: batches.some((row) => row.check_required),
            blocker_note: noted?.blocker_note ?? null,
        },
    };
};

/** The net ordered quantity of a PO Item: ordered minus cancelled. */
export const netQuantityOf = (item: { ordered_qty: Prisma.Decimal; cancelled_qty: Prisma.Decimal }): Prisma.Decimal => item.ordered_qty.minus(item.cancelled_qty);

/** The batches of one PO Item as plain facts, by batch number. */
export const loadBatchFacts = (tx: Prisma.TransactionClient, poItemId: string) =>
    tx.purchaseTrackingProductionBatch.findMany({ where: { po_item_id: poItemId }, orderBy: { batch_no: "asc" } });

/**
 * Writes the item level production row from the batches of the item (PB-BR5): created for the first batch, updated after, and
 * removed when no batch is left. The revision of the summary rises on every change. Call it inside the batch command
 * transaction, after the batch write, under the PO row lock. Returns the row, or null when it was removed.
 */
export const recomputeItemSummary = async (tx: Prisma.TransactionClient, input: { po_id: string; po_item_id: string; email: string }) => {
    const item = await tx.purchaseOrderItem.findUniqueOrThrow({ where: { id: input.po_item_id }, select: { ordered_qty: true, cancelled_qty: true } });
    const batches = await loadBatchFacts(tx, input.po_item_id);
    const { summary } = summarizeBatches(batches, netQuantityOf(item));
    const existing = await tx.purchaseTrackingProduction.findUnique({ where: { po_item_id: input.po_item_id } });
    if (summary === null) {
        if (existing) await tx.purchaseTrackingProduction.delete({ where: { id: existing.id } });
        return null;
    }
    const data = { ...summary, updated_by: input.email };
    return existing
        ? tx.purchaseTrackingProduction.update({ where: { id: existing.id }, data: { ...data, revision: existing.revision + 1 } })
        : tx.purchaseTrackingProduction.create({ data: { ...data, po_id: input.po_id, po_item_id: input.po_item_id, created_by: input.email } });
};
