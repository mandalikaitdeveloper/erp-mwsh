import type { z } from "zod";
import { isLotBatchOpen } from "@erp/shared/qc/incoming/final-decision-calculation";
import prisma from "../../../../config/prisma.js";
import { AppError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaUniqueViolationOn } from "../../../../lib/prisma-errors.js";
import {
    assertPurchaseCategory,
    findQcReplay,
    lockLots,
    qcNotFound,
    qcRequestHash,
    qcScope,
    staleVersion,
    stateInvalid,
    toQty,
    writeAuditEvents,
    type LockedLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import type { RequestQCIncomingSupplierBatchSchema } from "./incoming.schema.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockIncoming,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
    type ReplayAccess,
} from "./internal/incoming-lock.shared.js";
import { SUPPLIER_BATCH_SOURCE } from "./internal/incoming-read.shared.js";

// QC Incoming, Ubah Terima Fisik: the supplier batch of the open lots (docs/modules/qc/final-decision/flow.md → "Change the
// supplier batch", BR41-BR47). Lock order: Incoming, then every lot of the requested items (a part of "PO, Incoming, lot",
// D14). No stock and no PO coverage change, so the PO is not locked, and no version changes.

export type SupplierBatchInput = z.output<typeof RequestQCIncomingSupplierBatchSchema>;
/** A line with a supplier batch. A marked line (`supplier_batch_absent`) waits for plan T12, which implements the mark (BR61). */
type SupplierBatchLine = SupplierBatchInput["lots"][number] & { supplier_batch: string };
type SupplierBatchChange = Omit<SupplierBatchInput, "lots"> & { lots: SupplierBatchLine[] };

const ITEM_BATCH_KEY = "qc_lots_item_supplier_batch_key";
const AUDIT_KEY = "qc_audit_events_idempotency_scope_idempotency_key_key";

const DUPLICATE_MESSAGE = "Item PO dan batch supplier tidak boleh duplikat";
const UNCHANGED_MESSAGE = "Tidak ada batch yang berubah";
const ABSENT_PENDING_MESSAGE = "Tidak ada batch belum dapat disimpan di Ubah Terima Fisik";

/** I12, AC57: the field of each line whose batch another lot of its item has after the change. */
const duplicateBatch = (indexes: readonly number[]) => new ValidationError(
    DUPLICATE_MESSAGE, indexes.map((index) => ({ path: ["lots", index, "supplier_batch"], message: DUPLICATE_MESSAGE })), 400, "QC_SUPPLIER_BATCH_DUPLICATE",
);

/** Only a unique violation of the audit key means a concurrent identical request (N6); a slug collision is an error. */
const isAuditKeyRace = (err: unknown): boolean => !(err instanceof AppError) && isPrismaUniqueViolationOn(err, AUDIT_KEY);

type ChangedLine = { index: number; lot: LockedLot; line: SupplierBatchLine };

/** Interim of plan T29 (L115): a marked line answers 422 at `lots.<i>.supplier_batch_absent` until T12 replaces this check. */
function withSupplierBatches(data: SupplierBatchInput): SupplierBatchChange {
    const lots = data.lots.flatMap((line) => (line.supplier_batch === undefined ? [] : [{ ...line, supplier_batch: line.supplier_batch }]));
    if (lots.length === data.lots.length) return { ...data, lots };
    const marked = data.lots.flatMap((line, index) => (line.supplier_batch === undefined ? [index] : []));
    throw new ValidationError(ABSENT_PENDING_MESSAGE, marked.map((index) => ({ path: ["lots", index, "supplier_batch_absent"], message: ABSENT_PENDING_MESSAGE })));
}

/** The answer of a change; `changed_lots` counts the lots whose batch changed, 0 on a replay (BE1-08, S02). */
export type SupplierBatchResult = IncomingResult & { changed_lots: number };

/**
 * Changes the supplier batch of open lots of one Incoming. A replay of the same key returns the first answer (S11).
 * Refusals: 404 `QC_DOCUMENT_NOT_FOUND` for an unknown Incoming or a lot of another Incoming; 403 without the PO category
 * `read` and `receive` keys (BR46); 400 `QC_STATE_INVALID` for an Incoming before its receipt or cancelled, and for a lot
 * after its final decision or "Tolak seluruh lot" (BR44); 409 `STALE_VERSION` when a stored batch is not the expected one
 * (D12); 400 `QC_SUPPLIER_BATCH_UNCHANGED` when no line changes; 400 `QC_SUPPLIER_BATCH_DUPLICATE` at each line whose batch
 * another lot of its item has (I12, BR47); 409 `IDEMPOTENCY_CONFLICT` for the same key with another request; 422 `VALIDATION_ERROR`
 * at each marked line, before any read (interim until plan T12).
 */
export const changeSupplierBatches = async (slug: string, input: SupplierBatchInput, actor: QCActor): Promise<SupplierBatchResult> => {
    const data = withSupplierBatches(input);
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_SUPPLIER_BATCH", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug,
            lots: data.lots.map((line) => ({ lot_slug: line.lot_slug, expected_supplier_batch: line.expected_supplier_batch, supplier_batch: line.supplier_batch })),
        }),
    };
    const access: ReplayAccess = { actor, action: "receive" };
    const replay = await storedReplay(prisma, idempotency, access);
    if (replay) return { ...replay, changed_lots: 0 };
    const identity = await findIncomingIdentity(prisma, slug);
    let changedLots = 0;
    const result = await settleMutation(prisma, idempotency, access, async () => {
        const saved = await prisma.$transaction((tx) => changeBatches(tx, { incomingId: identity.id, data, actor, idempotency }), TX_OPTIONS);
        changedLots = saved.changed_lots;
        return saved.incoming;
    }, isAuditKeyRace);
    return { ...result, changed_lots: result.replayed ? 0 : changedLots };
};

// The body below stays one function (G11 exception): the checks read the rows that its own locks hold, and the clear, the
// set, the history, and the keyed event are the writes of one transaction. A split would pass the locked rows and the
// changed lines between steps that are only valid in this order.
async function changeBatches(
    tx: QCClient, { incomingId, data, actor, idempotency }: { incomingId: string; data: SupplierBatchChange; actor: QCActor; idempotency: QCIdempotency },
): Promise<{ incoming: Outcome; changed_lots: number }> {
    const incoming = await lockIncoming(tx, incomingId);
    // A concurrent identical request that committed first makes a replay, not a refusal (L232).
    const concurrent = await findQcReplay(tx, idempotency);
    if (concurrent?.incoming_id) return { incoming: null, changed_lots: 0 };
    const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: incoming.po_id }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    assertPurchaseCategory(actor, po.supplier, "read");
    assertPurchaseCategory(actor, po.supplier, "receive");
    if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");

    const lots = await lockItemLots(tx, incoming.id, data.lots.map((line) => line.lot_slug));
    const bySlug = new Map(lots.map((lot) => [lot.slug, lot]));
    const changed: ChangedLine[] = [];
    for (const [index, line] of data.lots.entries()) {
        const lot = bySlug.get(line.lot_slug);
        // lockItemLots already answers 404 for a missing lot; this check keeps the type honest without an assertion (G07).
        if (lot === undefined) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
        // I15, BR44: the batch is fixed from the final decision or "Tolak seluruh lot" on.
        if (!isLotBatchOpen({ hold_qty: toQty(lot.hold_qty) })) throw stateInvalid(`Lot ${lot.lot_code} sudah diputuskan. Batch supplier tidak dapat diubah.`);
        if (lot.supplier_batch !== line.expected_supplier_batch) throw staleVersion();
        if (lot.supplier_batch !== line.supplier_batch) changed.push({ index, lot, line });
    }
    if (changed.length === 0) throw new ValidationError(UNCHANGED_MESSAGE, [{ path: ["lots"], message: UNCHANGED_MESSAGE }], 400, "QC_SUPPLIER_BATCH_UNCHANGED");
    const duplicates = duplicateLines(lots, changed);
    if (duplicates.length > 0) throw duplicateBatch(duplicates);

    // Clear, then set: a swap of two batches never meets the unique index of I12 in between.
    await tx.qCLot.updateMany({ where: { id: { in: changed.map(({ lot }) => lot.id) } }, data: { supplier_batch: null } });
    try {
        await tx.$executeRaw`
            UPDATE qc_lots AS lot SET supplier_batch = change.batch
            FROM unnest(${changed.map(({ lot }) => lot.id)}::uuid[], ${changed.map(({ line }) => line.supplier_batch)}::text[]) AS change(id, batch)
            WHERE lot.id = change.id
        `;
    } catch (err) {
        if (isPrismaUniqueViolationOn(err, ITEM_BATCH_KEY)) throw duplicateBatch(changed.map(({ index }) => index));
        throw err;
    }
    await tx.qCLotBatchChange.createMany({
        data: changed.map(({ lot, line }) => ({
            slug: `qcbc-${crypto.randomUUID()}`, lot_id: lot.id, old_value: lot.supplier_batch, new_value: line.supplier_batch, changed_by: actor.email, changed_by_id: actor.id,
        })),
    });
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_UPDATED",
        owner: { incoming_id: incoming.id },
        actor,
        idempotency,
        source_type: SUPPLIER_BATCH_SOURCE,
        payload: {
            kind: "SUPPLIER_BATCH",
            lots: changed.map(({ lot, line }) => ({ lot_slug: lot.slug, lot_code: lot.lot_code, from: lot.supplier_batch, to: line.supplier_batch })),
        },
    }]);
    return { incoming: await storeResult(tx, idempotency, incoming.id), changed_lots: changed.length };
}

/**
 * Locks every lot of the items of the requested lots, closed lots too, in two reads and one lock (D09, I12). A requested lot
 * of another Incoming, or one missing after the lock, answers 404 (L045).
 */
async function lockItemLots(tx: QCClient, incomingId: string, slugs: readonly string[]): Promise<LockedLot[]> {
    const requested = await tx.qCLot.findMany({ where: { incoming_id: incomingId, slug: { in: [...slugs] } }, select: { incoming_item_id: true } });
    if (requested.length !== slugs.length) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    const siblings = await tx.qCLot.findMany({ where: { incoming_item_id: { in: requested.map((lot) => lot.incoming_item_id) } }, select: { id: true } });
    const lots = await lockLots(tx, siblings.map((lot) => lot.id));
    const locked = new Set(lots.map((lot) => lot.slug));
    if (slugs.some((slug) => !locked.has(slug))) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    return lots;
}

/** The request lines whose new batch another lot of the item has after the change. Lots without a batch do not count (I12). */
function duplicateLines(lots: readonly LockedLot[], changed: readonly ChangedLine[]): number[] {
    const after = new Map(lots.map((lot) => [lot.id, lot.supplier_batch]));
    for (const { lot, line } of changed) after.set(lot.id, line.supplier_batch);
    const pairKey = (itemId: string, batch: string) => `${itemId}\u0000${batch}`;
    const owners = new Map<string, number>();
    for (const lot of lots) {
        const batch = after.get(lot.id);
        if (batch) owners.set(pairKey(lot.incoming_item_id, batch), (owners.get(pairKey(lot.incoming_item_id, batch)) ?? 0) + 1);
    }
    return changed.filter(({ lot, line }) => (owners.get(pairKey(lot.incoming_item_id, line.supplier_batch)) ?? 0) > 1).map(({ index }) => index);
}
