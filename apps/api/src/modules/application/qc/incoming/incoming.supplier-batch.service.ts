import type { z } from "zod";
import { isLotBatchOpen } from "@erp/shared/qc/incoming/final-decision-calculation";
import prisma from "../../../../config/prisma.js";
import { AppError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaUniqueViolationOn } from "../../../../lib/prisma-errors.js";
import {
    assertQcCategory,
    dateOnly,
    findQcReplay,
    lockItemLots,
    qcNotFound,
    qcRequestHash,
    qcScope,
    staleVersion,
    stateInvalid,
    toQty,
    writeAuditEvents,
    type LockedItemLot,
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
import { SJ_NUMBER_SOURCE, SUPPLIER_BATCH_SOURCE } from "./internal/incoming-read.shared.js";

// QC Incoming, Ubah Terima Fisik: the supplier batch of the open lots (docs/modules/qc/final-decision/flow.md → "Change the
// supplier batch", BR41-BR47), and "Tidak ada batch" with the internal batch number (flow.md → "Internal batch number", BR61,
// BR62). The replacement of the internal SJ number by the real one (flow.md → Replacement, BR68–BR71) runs in the same request.
// Lock order: Incoming, then every lot of the requested items (every lot of the Incoming when the request sets its first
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
type ChangedLine = { index: number; lot: LockedItemLot; batch: string; internal: boolean };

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
    // BR68: the parsed replacement, only when present, so a request without it keeps its hash (L464).
    ...(data.sj !== undefined && { sj: { expected_delivery_note_number: data.sj.expected_delivery_note_number, delivery_note_number: data.sj.delivery_note_number, delivery_note_date: data.sj.delivery_note_date } }),
});

/** The old and the new SJ data of a replacement (BR71): the payload of its event, as `QCTimelineSjChangeSchema` reads it. */
export type SjChange = { from: string; from_date: string; to: string; to_date: string };

/**
 * The answer of a change. `changed_lots` counts the lots whose batch changed (BE1-08, S02); `sj_change` is the replacement of the
 * internal SJ number, for the activity log (flow.md → Replacement, step 6). A replay has 0 and null.
 */
export type SupplierBatchResult = IncomingResult & { changed_lots: number; sj_change: SjChange | null };
type ChangeSummary = Pick<SupplierBatchResult, "changed_lots" | "sj_change">;
const NO_CHANGE: ChangeSummary = { changed_lots: 0, sj_change: null };

/**
 * Changes the supplier batch of open lots of one Incoming, gives an open lot without a batch the internal batch number of the
 * Incoming ("Tidak ada batch", BR61), and replaces the internal SJ number with the real number and its date (`sj`, BR68–BR70).
 * All changes of one request save together (AC101). A replay of the same key returns the first answer (S11).
 * Refusals: 404 `QC_DOCUMENT_NOT_FOUND` for an unknown Incoming or a lot of another Incoming; 403 without the PO category
 * `read` and `receive` keys (BR46); 400 `QC_STATE_INVALID` for an Incoming before its receipt or cancelled, for a lot after
 * its final decision or "Tolak seluruh lot" (BR44), for a marked line on a lot with a supplier batch (BR61), and at `sj` for a
 * stored SJ number without the mark (BR69, AB34); 409 `STALE_VERSION` when a stored batch or SJ number is not the expected one
 * (D12, AB35); 400 `QC_SJ_NUMBER_INTERNAL` for a real number equal to the internal number; 400 `STOCK_DATE_INVALID` for an SJ
 * date after Tanggal terima (BR69); 400 `QC_SUPPLIER_BATCH_UNCHANGED` when `lots` changes no line;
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
    if (replay) return { ...replay, ...NO_CHANGE };
    const identity = await findIncomingIdentity(prisma, slug);
    let summary = NO_CHANGE;
    const result = await settleMutation(prisma, idempotency, access, async () => {
        const saved = await prisma.$transaction((tx) => changeBatches(tx, { incomingId: identity.id, data, actor, idempotency }), TX_OPTIONS);
        summary = saved.summary;
        return saved.incoming;
    }, isAuditKeyRace);
    return { ...result, ...(result.replayed ? NO_CHANGE : summary) };
};

// One transaction in the steps of flow.md → Replacement: the checks of the locked Incoming, the SJ checks, the lot step, the SJ
// write, then the events and one `storeResult` last, so a replay returns the saved SJ data, history, and lots (N3).
async function changeBatches(
    tx: QCClient, { incomingId, data, actor, idempotency }: { incomingId: string; data: SupplierBatchInput; actor: QCActor; idempotency: QCIdempotency },
): Promise<{ incoming: Outcome; summary: ChangeSummary }> {
    const incoming = await lockIncoming(tx, incomingId);
    // A concurrent identical request that committed first makes a replay, not a refusal (L232).
    const concurrent = await findQcReplay(tx, idempotency);
    if (concurrent?.incoming_id) return { incoming: null, summary: NO_CHANGE };
    const stored = await tx.qCIncoming.findUniqueOrThrow({
        where: { id: incoming.id },
        select: {
            internal_batch_number: true, delivery_note_number: true, delivery_note_date: true, delivery_note_number_internal: true, received_on: true,
            po: { select: { supplier: { select: { is_fragrance: true, source: true } } } },
        },
    });
    assertQcCategory(actor, stored.po.supplier, "read");
    assertQcCategory(actor, stored.po.supplier, "receive");
    if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
    // Step 1: the SJ checks on the locked row. The Incoming lock makes a second replacement wait and then read the new number (AB35).
    const sjChange = data.sj === undefined ? null : sjChangeOf(stored, data.sj);
    // Step 2: the lots. A request without `lots` locks no lot, so a replacement needs no open lot (BR68).
    const changed = data.lots === undefined ? [] : await changeLots(tx, { incomingId: incoming.id, storedNumber: stored.internal_batch_number, data, actor });
    // Step 3: no lot and not the internal number of the Incoming change (BR70, I19). The guard of I23 allows this write once.
    if (sjChange !== null) {
        await tx.qCIncoming.update({
            where: { id: incoming.id },
            data: { delivery_note_number: sjChange.to, delivery_note_date: new Date(`${sjChange.to_date}T00:00:00.000Z`), delivery_note_number_internal: false },
        });
    }
    // Step 4: one keyed event per request; a replacement adds its own event without a key, which the timeline shows (BR71).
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
    }, ...(sjChange === null ? [] : [{
        event_type: "INCOMING_UPDATED" as const, owner: { incoming_id: incoming.id }, actor, source_type: SJ_NUMBER_SOURCE, payload: sjChange,
    }])]);
    return { incoming: await storeResult(tx, idempotency, incoming.id), summary: { changed_lots: changed.length, sj_change: sjChange } };
}

type StoredSj = { delivery_note_number: string | null; delivery_note_date: Date | null; delivery_note_number_internal: boolean; internal_batch_number: string | null; received_on: Date | null };

/** 400 at a field of `sj`, with the code of the rule (api.md → Goods without an SJ number). */
const sjRefusal = (path: Array<string | number>, message: string, code: string) => new ValidationError(message, [{ path, message }], 400, code);

/**
 * The replacement of the internal SJ number (BR68, BR69), in the order of api.md: another stored number than the expected one
 * answers 409 (AB35); a stored number without the mark is a real number and stays (AB34); the real number differs from the
 * internal number; its date is not after Tanggal terima.
 */
function sjChangeOf(stored: StoredSj, sj: NonNullable<SupplierBatchInput["sj"]>): SjChange {
    if (stored.delivery_note_number !== sj.expected_delivery_note_number) throw staleVersion();
    // I22: a marked row has its number, date, and internal number, so the null checks only narrow the types.
    if (!stored.delivery_note_number_internal || stored.delivery_note_number === null || stored.delivery_note_date === null) {
        throw sjRefusal(["sj"], "Nomor SJ asli tidak dapat diubah", "QC_STATE_INVALID");
    }
    if (sj.delivery_note_number === stored.internal_batch_number) throw sjRefusal(["sj", "delivery_note_number"], "Nomor sama dengan nomor internal", "QC_SJ_NUMBER_INTERNAL");
    if (stored.received_on === null || sj.delivery_note_date > dateOnly(stored.received_on)) {
        throw sjRefusal(["sj", "delivery_note_date"], "Tanggal SJ tidak boleh setelah tanggal terima", "STOCK_DATE_INVALID");
    }
    return { from: stored.delivery_note_number, from_date: dateOnly(stored.delivery_note_date), to: sj.delivery_note_number, to_date: sj.delivery_note_date };
}

// The lot step stays one function (G11 exception): the checks read the rows that its own locks hold, and the number, the clear,
// the set, and the history are writes that are only valid in this order. A split would pass the locked rows between them.
async function changeLots(
    tx: QCClient, { incomingId, storedNumber, data, actor }: { incomingId: string; storedNumber: string | null; data: SupplierBatchInput; actor: QCActor },
): Promise<ChangedLine[]> {
    const number = internalNumberOf(storedNumber, data);
    const lots = await lockRequestedLots(tx, incomingId, linesOf(data).map((line) => line.lot_slug), number.first ? "incoming" : "requested-items");
    const changed = changedLines(lots, data, number.value);
    if (changed.length === 0) throw new ValidationError(UNCHANGED_MESSAGE, [{ path: ["lots"], message: UNCHANGED_MESSAGE }], 400, "QC_SUPPLIER_BATCH_UNCHANGED");
    if (number.first) {
        await assertInternalBatchFree(tx, incomingId, number.value);
        assertNumberApartFromBatches(lots, number.value);
    }
    const [duplicate, ...duplicates] = duplicateDetails(lots, changed);
    if (duplicate) throw duplicateBatch([duplicate, ...duplicates]);

    // I19, I20: the Incoming stores a first number before any lot takes it.
    if (number.first) await storeInternalBatch(tx, incomingId, number.value);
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
    return changed;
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
function changedLines(lots: readonly LockedItemLot[], data: SupplierBatchInput, number: string | null): ChangedLine[] {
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
function markOnSupplierBatch(lot: LockedItemLot, index: number): ValidationError {
    const message = `Lot ${lot.lot_code} sudah punya batch supplier. Tidak ada batch hanya untuk lot tanpa batch.`;
    return new ValidationError(message, [{ path: ["lots", index], message }], 400, "QC_STATE_INVALID");
}

/** ASSUMPTION 3, I19: a first number never equals a supplier batch of a lot of the Incoming, of any item, closed lots too. */
function assertNumberApartFromBatches(lots: readonly LockedItemLot[], number: string): void {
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
async function lockRequestedLots(tx: QCClient, incomingId: string, slugs: readonly string[], scope: LotLockScope): Promise<LockedItemLot[]> {
    const requested = await tx.qCLot.findMany({ where: { incoming_id: incomingId, slug: { in: [...slugs] } }, select: { incoming_item_id: true } });
    if (requested.length !== slugs.length) throw qcNotFound("Lot tidak ditemukan pada Incoming ini");
    const siblings = await tx.qCLot.findMany({
        where: scope === "incoming" ? { incoming_id: incomingId } : { incoming_item_id: { in: requested.map((lot) => lot.incoming_item_id) } },
        select: { id: true },
    });
    const lots = await lockItemLots(tx, siblings.map((lot) => lot.id));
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
function duplicateDetails(lots: readonly LockedItemLot[], changed: readonly ChangedLine[]): Detail[] {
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
