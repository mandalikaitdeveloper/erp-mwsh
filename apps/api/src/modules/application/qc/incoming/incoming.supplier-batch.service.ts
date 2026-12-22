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
import {
    QC_BATCH_EQUALS_INTERNAL_MESSAGE,
    QC_INTERNAL_BATCH_REQUIRED_MESSAGE,
    type RequestQCIncomingSupplierBatchSchema,
} from "./incoming.schema.js";
import { assertInternalBatchFree, internalBatchFixed, storeInternalBatch } from "./internal/incoming-internal-batch.shared.js";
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
// supplier batch", BR41-BR47), and "Tidak ada batch" with the internal batch number (flow.md → "Internal batch number", BR61,
// BR62). Lock order: Incoming, then every lot of the requested items (every lot of the Incoming when the request sets its first
// number), then the advisory lock of the number (a part of "PO, Incoming, lot, numbers", D14). No stock and no PO coverage
// change, so the PO is not locked, and no version changes.

export type SupplierBatchInput = z.output<typeof RequestQCIncomingSupplierBatchSchema>;

const ITEM_BATCH_KEY = "qc_lots_item_supplier_batch_key";
const AUDIT_KEY = "qc_audit_events_idempotency_scope_idempotency_key_key";

const DUPLICATE_MESSAGE = "Item PO dan batch supplier tidak boleh duplikat";
// The label of the number is "Nomor internal" (BR64).
const ABSENT_DUPLICATE_MESSAGE = "Item PO ini sudah punya lot dengan nomor internal";
const UNCHANGED_MESSAGE = "Tidak ada batch yang berubah";

type Detail = { path: Array<string | number>; message: string };

/** I12, AC57, ASSUMPTION 4: 400 at the field of each line whose value another lot of its item has after the change. */
const duplicateBatch = (details: readonly [Detail, ...Detail[]]) => new ValidationError(details[0].message, details, 400, "QC_SUPPLIER_BATCH_DUPLICATE");

/** Only a unique violation of the audit key means a concurrent identical request (N6); a slug collision is an error. */
const isAuditKeyRace = (err: unknown): boolean => !(err instanceof AppError) && isPrismaUniqueViolationOn(err, AUDIT_KEY);

/** 422 at the field: a marked line on an Incoming without a stored number needs the number (api.md → Supplier batch request). */
const internalBatchRequired = () => new ValidationError(
    QC_INTERNAL_BATCH_REQUIRED_MESSAGE, [{ path: ["internal_batch_number"], message: QC_INTERNAL_BATCH_REQUIRED_MESSAGE }],
);

/** The lot lines of a request. A request without `lots` changes no lot (BR68, api.md → Goods without an SJ number). */
const linesOf = (data: SupplierBatchInput) => data.lots ?? [];

/** A line that changes its lot: the new value and its mark (`internal`: the internal batch number, BR61). */
type ChangedLine = { index: number; lot: LockedLot; batch: string; internal: boolean };

/** The internal batch number of the request: the stored one, or a first number that the Incoming stores before the lots (I19). */
type InternalNumber = { value: string; first: true } | { value: string | null; first: false };

/**
 * The request hash (S11). The number and each line mark join only when present, so a request from before plan T12 keeps its
 * hash (api.md → Replay, L464). `lots` is optional since BR68 and keeps its place when present.
 */
const requestHash = (slug: string, data: SupplierBatchInput): string => qcRequestHash({
    slug,
    ...(data.lots !== undefined && {
        lots: data.lots.map((line) => ({
            lot_slug: line.lot_slug,
            expected_supplier_batch: line.expected_supplier_batch,
            supplier_batch: line.supplier_batch,
            ...(line.supplier_batch_absent && { supplier_batch_absent: true }),
        })),
    }),
    ...(data.internal_batch_number !== undefined && { internal_batch_number: data.internal_batch_number }),
});

/** The answer of a change; `changed_lots` counts the lots whose batch changed, 0 on a replay (BE1-08, S02). */
export type SupplierBatchResult = IncomingResult & { changed_lots: number };

/**
 * Changes the supplier batch of open lots of one Incoming, or gives an open lot without a batch the internal batch number of
 * the Incoming ("Tidak ada batch", BR61). A replay of the same key returns the first answer (S11).
 * Refusals: 404 `QC_DOCUMENT_NOT_FOUND` for an unknown Incoming or a lot of another Incoming; 403 without the PO category
 * `read` and `receive` keys (BR46); 400 `QC_STATE_INVALID` for an Incoming before its receipt or cancelled, for a lot after
 * its final decision or "Tolak seluruh lot" (BR44), and for a marked line on a lot with a supplier batch (BR61); 409
 * `STALE_VERSION` when a stored batch is not the expected one (D12); 400 `QC_SUPPLIER_BATCH_UNCHANGED` when no line changes;
 * 400 `QC_SUPPLIER_BATCH_DUPLICATE` at each line whose value another lot of its item has (I12, BR47, ASSUMPTION 4), at a typed
 * batch equal to the internal number, and at `internal_batch_number` for a first number equal to a supplier batch of the
 * Incoming (ASSUMPTION 3); 422 at `internal_batch_number` for a marked line without a number on an Incoming without one;
 * 400 `QC_INTERNAL_BATCH_FIXED` for another number than the stored one; 400 `QC_INTERNAL_BATCH_TAKEN` for a number of
 * another Incoming (BR59); 409 `IDEMPOTENCY_CONFLICT` for the same key with another request.
 */
export const changeSupplierBatches = async (slug: string, data: SupplierBatchInput, actor: QCActor): Promise<SupplierBatchResult> => {
    const idempotency: QCIdempotency = { scope: qcScope("QC_INCOMING_SUPPLIER_BATCH", actor.id), key: data.idempotency_key, hash: requestHash(slug, data) };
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

// The body below stays one function (G11 exception): the checks read the rows that its own locks hold, and the number, the
// clear, the set, the history, and the keyed event are the writes of one transaction. A split would pass the locked rows and
// the changed lines between steps that are only valid in this order.
async function changeBatches(
    tx: QCClient, { incomingId, data, actor, idempotency }: { incomingId: string; data: SupplierBatchInput; actor: QCActor; idempotency: QCIdempotency },
): Promise<{ incoming: Outcome; changed_lots: number }> {
    const incoming = await lockIncoming(tx, incomingId);
    // A concurrent identical request that committed first makes a replay, not a refusal (L232).
    const concurrent = await findQcReplay(tx, idempotency);
    if (concurrent?.incoming_id) return { incoming: null, changed_lots: 0 };
    const stored = await tx.qCIncoming.findUniqueOrThrow({
        where: { id: incoming.id },
        select: { internal_batch_number: true, po: { select: { supplier: { select: { is_fragrance: true, source: true } } } } },
    });
    assertPurchaseCategory(actor, stored.po.supplier, "read");
    assertPurchaseCategory(actor, stored.po.supplier, "receive");
    if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
    const number = internalNumberOf(stored.internal_batch_number, data);

    const lots = await lockRequestedLots(tx, incoming.id, linesOf(data).map((line) => line.lot_slug), number.first ? "incoming" : "requested-items");
    const changed = changedLines(lots, data, number.value);
    if (changed.length === 0) throw new ValidationError(UNCHANGED_MESSAGE, [{ path: ["lots"], message: UNCHANGED_MESSAGE }], 400, "QC_SUPPLIER_BATCH_UNCHANGED");
    if (number.first) {
        await assertInternalBatchFree(tx, incoming.id, number.value);
        assertNumberApartFromBatches(lots, number.value);
    }
    const [duplicate, ...duplicates] = duplicateDetails(lots, changed);
    if (duplicate) throw duplicateBatch([duplicate, ...duplicates]);

    // I19, I20: the Incoming stores a first number before any lot takes it.
    if (number.first) await storeInternalBatch(tx, incoming.id, number.value);
    // Clear, then set: a swap of two batches never meets the unique index of I12 in between, and I20 holds after each write.
    await tx.qCLot.updateMany({ where: { id: { in: changed.map(({ lot }) => lot.id) } }, data: { supplier_batch: null, supplier_batch_internal: false } });
    try {
        await tx.$executeRaw`
            UPDATE qc_lots AS lot SET supplier_batch = change.batch, supplier_batch_internal = change.internal
            FROM unnest(
                ${changed.map(({ lot }) => lot.id)}::uuid[], ${changed.map(({ batch }) => batch)}::text[], ${changed.map(({ internal }) => internal)}::boolean[]
            ) AS change(id, batch, internal)
            WHERE lot.id = change.id
        `;
    } catch (err) {
        if (!isPrismaUniqueViolationOn(err, ITEM_BATCH_KEY)) throw err;
        const [first, ...rest] = changed.map(duplicateDetailOf);
        throw first ? duplicateBatch([first, ...rest]) : err;
    }
    await tx.qCLotBatchChange.createMany({
        data: changed.map(({ lot, batch, internal }) => ({
            slug: `qcbc-${crypto.randomUUID()}`, lot_id: lot.id, old_value: lot.supplier_batch, old_internal: lot.supplier_batch_internal,
            new_value: batch, new_internal: internal, changed_by: actor.email, changed_by_id: actor.id,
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
            lots: changed.map(({ lot, batch, internal }) => ({
                lot_slug: lot.slug, lot_code: lot.lot_code, from: lot.supplier_batch, to: batch, from_internal: lot.supplier_batch_internal, to_internal: internal,
            })),
        },
    }]);
    return { incoming: await storeResult(tx, idempotency, incoming.id), changed_lots: changed.length };
}

/**
 * The internal number of the request (api.md → Supplier batch request). A stored number accepts only itself as the root number
 * (400 `QC_INTERNAL_BATCH_FIXED`). Without one, a marked line needs the root number (422), which then is a first number.
 */
function internalNumberOf(stored: string | null, data: SupplierBatchInput): InternalNumber {
    if (stored !== null) {
        if (data.internal_batch_number !== undefined && data.internal_batch_number !== stored) throw internalBatchFixed(stored);
        return { value: stored, first: false };
    }
    // The route refuses a number without a marked line (validateQCSupplierBatchRequest).
    if (!linesOf(data).some((line) => line.supplier_batch_absent)) return { value: null, first: false };
    if (data.internal_batch_number === undefined) throw internalBatchRequired();
    return { value: data.internal_batch_number, first: true };
}

/**
 * The lines that change their lot (flow.md → "Change the supplier batch" step 4, "Internal batch number"). A typed batch equal
 * to the internal number is refused before the shortcut for a line with the stored value (ASSUMPTION 3). A marked line takes
 * the number on a lot without a batch, skips a lot that has it, and is refused on a lot with a supplier batch (BR61).
 */
function changedLines(lots: readonly LockedLot[], data: SupplierBatchInput, number: string | null): ChangedLine[] {
    const bySlug = new Map(lots.map((lot) => [lot.slug, lot]));
    const changed: ChangedLine[] = [];
    for (const [index, line] of linesOf(data).entries()) {
        const lot = bySlug.get(line.lot_slug);
        // lockRequestedLots already answers 404 for a missing lot; this check keeps the type honest without an assertion (G07).
        if (lot === undefined) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
        // I15, BR44: the batch is fixed from the final decision or "Tolak seluruh lot" on.
        if (!isLotBatchOpen({ hold_qty: toQty(lot.hold_qty) })) throw stateInvalid(`Lot ${lot.lot_code} sudah diputuskan. Batch supplier tidak dapat diubah.`);
        if (lot.supplier_batch !== line.expected_supplier_batch) throw staleVersion();
        if (line.supplier_batch === undefined) {
            if (lot.supplier_batch_internal) continue;
            if (lot.supplier_batch !== null) throw markOnSupplierBatch(lot, index);
            if (number === null) throw internalBatchRequired();
            changed.push({ index, lot, batch: number, internal: true });
            continue;
        }
        if (line.supplier_batch === number) {
            throw duplicateBatch([{ path: ["lots", index, "supplier_batch"], message: QC_BATCH_EQUALS_INTERNAL_MESSAGE }]);
        }
        if (lot.supplier_batch !== line.supplier_batch) changed.push({ index, lot, batch: line.supplier_batch, internal: false });
    }
    return changed;
}

/** BR61: the mark only fills an empty batch. */
function markOnSupplierBatch(lot: LockedLot, index: number): ValidationError {
    const message = `Lot ${lot.lot_code} sudah punya batch supplier. Tidak ada batch hanya untuk lot tanpa batch.`;
    return new ValidationError(message, [{ path: ["lots", index], message }], 400, "QC_STATE_INVALID");
}

/** ASSUMPTION 3, I19: a first number never equals a supplier batch of a lot of the Incoming, of any item, closed lots too. */
function assertNumberApartFromBatches(lots: readonly LockedLot[], number: string): void {
    const owner = lots.find((lot) => lot.supplier_batch === number);
    if (owner === undefined) return;
    const message = `Nomor sama dengan batch supplier ${owner.lot_code}`;
    throw new ValidationError(message, [{ path: ["internal_batch_number"], message }], 400, "QC_SUPPLIER_BATCH_DUPLICATE");
}

/**
 * The lots that a change locks: every lot of the items of the requested lots (`requested-items`, D09, I12), or every lot of the
 * Incoming (`incoming`), which a first number needs for the check of ASSUMPTION 3. Closed lots count in both.
 */
type LotLockScope = "incoming" | "requested-items";

/**
 * Locks the lots of the scope, closed lots too, in two reads and one lock. A requested lot of another Incoming, or one missing
 * after the lock, answers 404 (L045).
 */
async function lockRequestedLots(tx: QCClient, incomingId: string, slugs: readonly string[], scope: LotLockScope): Promise<LockedLot[]> {
    const requested = await tx.qCLot.findMany({ where: { incoming_id: incomingId, slug: { in: [...slugs] } }, select: { incoming_item_id: true } });
    if (requested.length !== slugs.length) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    const siblings = await tx.qCLot.findMany({
        where: scope === "incoming" ? { incoming_id: incomingId } : { incoming_item_id: { in: requested.map((lot) => lot.incoming_item_id) } },
        select: { id: true },
    });
    const lots = await lockLots(tx, siblings.map((lot) => lot.id));
    const locked = new Set(lots.map((lot) => lot.slug));
    if (slugs.some((slug) => !locked.has(slug))) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    return lots;
}

/** The field of a changed line: the batch field, or the "Tidak ada batch" mark of a marked line. */
function duplicateDetailOf({ index, internal }: ChangedLine): Detail {
    return internal
        ? { path: ["lots", index, "supplier_batch_absent"], message: ABSENT_DUPLICATE_MESSAGE }
        : { path: ["lots", index, "supplier_batch"], message: DUPLICATE_MESSAGE };
}

/** The changed lines whose new value another lot of the item has after the change. Lots without a batch do not count (I12). */
function duplicateDetails(lots: readonly LockedLot[], changed: readonly ChangedLine[]): Detail[] {
    const after = new Map(lots.map((lot) => [lot.id, lot.supplier_batch]));
    for (const { lot, batch } of changed) after.set(lot.id, batch);
    const pairKey = (itemId: string, batch: string) => `${itemId}\u0000${batch}`;
    const owners = new Map<string, number>();
    for (const lot of lots) {
        const batch = after.get(lot.id);
        if (batch) owners.set(pairKey(lot.incoming_item_id, batch), (owners.get(pairKey(lot.incoming_item_id, batch)) ?? 0) + 1);
    }
    return changed.filter(({ lot, batch }) => (owners.get(pairKey(lot.incoming_item_id, batch)) ?? 0) > 1).map(duplicateDetailOf);
}
