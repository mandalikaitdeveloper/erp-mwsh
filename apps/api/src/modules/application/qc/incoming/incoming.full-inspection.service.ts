import type { z } from "zod";
import { destructiveTestAtRe } from "@erp/shared/qc/incoming/decision-calculation";
import prisma from "../../../../config/prisma.js";
import { ValidationError } from "../../../../lib/errors.js";
import { readLotUnits } from "../internal/lot-unit.shared.js";
import {
    qcRequestHash,
    qcScope,
    refreshIncomingStatuses,
    stateInvalid,
    toQty,
    writeAuditEvents,
    type LockedItemLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import type { RequestQCIncomingFullInspectionSchema } from "./incoming.schema.js";
import { assertFullCountOffered } from "./internal/incoming-count-posting.shared.js";
import { assertFullSortOffered, loadDecisionHistory, waitsForSort } from "./internal/incoming-decision-rules.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockDecidableLot,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
    type ReplayAccess,
} from "./internal/incoming-lock.shared.js";

// QC Incoming, the move of an open HOLD to "Sortir 100%" or "Hitung 100%" by Kepala QC (docs/modules/qc/full-inspection/ BR13). The move
// adds only the order row: the HOLD, its Berita Acara, and the stock stay as they are (BR12). Lock order: PO, Incoming, lot.

export type FullInspectionInput = z.output<typeof RequestQCIncomingFullInspectionSchema>;

/** The HOLD that the order belongs to. */
type MovedHold = { owner: { count_id: string } | { decision_id: string }; ba_number: string | null };

/**
 * Moves the open HOLD of one check of a lot to a full inspection. The route guard is the release key; the service checks only the PO
 * category `read` key, never `receive` (AC16). A replay of the same key returns the first answer (S11).
 * Refusals: 404 `QC_DOCUMENT_NOT_FOUND` for an unknown Incoming or a lot of another Incoming; 403 without the category key; 409
 * `STALE_VERSION` for an old version of the Incoming or the lot; 400 `QC_STATE_INVALID` when the newest check is no HOLD or already has
 * an order; 422 `QC_FULL_INSPECTION_NOT_OFFERED` at `check` (BR4, A3); 422 at `reason` (BR14); 409 `IDEMPOTENCY_CONFLICT` for the same
 * key with another request.
 */
export const moveToFullInspection = async (slug: string, data: FullInspectionInput, actor: QCActor): Promise<IncomingResult> => {
    const { idempotency_key, ...content } = data;
    const idempotency: QCIdempotency = { scope: qcScope("QC_INCOMING_FULL_INSPECT", actor.id), key: idempotency_key, hash: qcRequestHash({ slug, ...content }) };
    const access: ReplayAccess = { actor, action: "read" };
    const replay = await storedReplay(prisma, idempotency, access);
    if (replay) return replay;
    const identity = await findIncomingIdentity(prisma, slug);
    return settleMutation(prisma, idempotency, access, () =>
        prisma.$transaction((tx) => orderFullInspection(tx, { identity, data, actor, idempotency }), TX_OPTIONS));
};

async function orderFullInspection(
    tx: QCClient, { identity, data, actor, idempotency }: { identity: { id: string; po_id: string }; data: FullInspectionInput; actor: QCActor; idempotency: QCIdempotency },
): Promise<Outcome> {
    const locked = await lockDecidableLot(tx, { identity, expected_version: data.expected_version, item: data, actor, idempotency });
    if (!locked) return null;
    const { incoming, lot } = locked;
    const { owner, ba_number } = data.check === "QUALITY" ? await sortableHold(tx, lot, data.reason) : await countableHold(tx, lot);

    // The order stores every reason that the request has, for both checks, so the history shows it (BR13; data.md → Reasons).
    const { id: orderId } = await tx.qCFullInspection.create({
        data: { slug: `qcfi-${crypto.randomUUID()}`, ...owner, at_check: false, reason: data.reason ?? null, created_by: actor.email, created_by_id: actor.id },
        select: { id: true },
    });
    // The new lot version makes a check that read the plain HOLD stale (flow.md → Locks). `refreshIncomingStatuses` does so for the Incoming.
    await tx.qCLot.update({ where: { id: lot.id }, data: { version: { increment: 1 } } });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_UPDATED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_FULL_INSPECTION", source_id: orderId,
        payload: { kind: "FULL_INSPECTION", check: data.check, ba_number },
    }]);
    return storeResult(tx, idempotency, incoming.id);
}

/**
 * The quality HOLD that can move to "Sortir 100%" (BR4, BR14): the newest check that is not corrected, with its own sample below the
 * undecided quantity without the waiting issues of a "Cek ulang" (AC48). A HOLD of the rest of a lot copies the plan of the first sample, so the plan alone does not show an own sample. Only
 * a destructive test at its Re makes the reason required.
 */
async function sortableHold(tx: QCClient, lot: LockedItemLot, typedReason: string | undefined): Promise<MovedHold> {
    const history = await loadDecisionHistory(tx, lot.id);
    const hold = history.rows.at(-1);
    if (hold?.result !== "HOLD") throw stateInvalid(`Lot ${lot.lot_code} tidak HOLD di Cek Kualitas`);
    if (await waitsForSort(tx, history)) throw stateInvalid(`Lot ${lot.lot_code} sudah menunggu hasil Sortir 100%`);
    assertFullSortOffered(hold.defect_qty === null ? null : hold.sampling_plan?.sample_size ?? null, lot.hold_qty, history, ["check"]);

    const tests = await tx.qCDecisionSpecialTest.findMany({
        where: { decision_id: hold.id }, orderBy: { position: "asc" }, select: { destructive: true, defect_qty: true, sample_size: true, ac: true },
    });
    const needsReason = destructiveTestAtRe(tests.map(({ destructive, defect_qty, sample_size, ac }) => ({ destructive, total_issue_qty: toQty(defect_qty), plan: { sample_size, ac } })));
    if (needsReason && !typedReason) throw new ValidationError("Alasan wajib diisi", [{ path: ["reason"], message: "Alasan wajib diisi" }]);
    return { owner: { decision_id: hold.id }, ba_number: hold.ba_number };
}

/** The quantity HOLD that can move to "Hitung 100%" (BR4, A3): the newest count that is not corrected. No rule asks for a reason. */
async function countableHold(tx: QCClient, lot: LockedItemLot): Promise<MovedHold> {
    const hold = await tx.qCCount.findFirst({
        where: { lot_id: lot.id, corrections: { none: {} } },
        orderBy: [{ created_at: "desc" }, { id: "desc" }],
        select: { id: true, outcome: true, ba_number: true, opened_box_count: true, full_inspection: { select: { id: true } }, box_lines: { select: { box_count: true } } },
    });
    if (hold?.outcome !== "HOLD") throw stateInvalid(`Lot ${lot.lot_code} tidak HOLD di Cek Kuantitas`);
    if (hold.full_inspection) throw stateInvalid(`Lot ${lot.lot_code} sudah menunggu hasil Hitung 100%`);
    assertFullCountOffered({
        total_box_count: hold.box_lines.reduce((total, line) => total + line.box_count, 0),
        opened_box_count: hold.opened_box_count,
        unit: (await readLotUnits(tx, [lot.id])).get(lot.id) ?? null,
    }, ["check"]);
    return { owner: { count_id: hold.id }, ba_number: hold.ba_number };
}
