import type { z } from "zod";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError } from "../../../../lib/errors.js";
import { countActiveHoldFiles, holdOwnerFk, isCorrectedHold, type HoldRef } from "../internal/hold-lock.shared.js";
import {
    assertPurchaseCategory,
    findQcReplay,
    lockLotsWithIncomings,
    qcNotFound,
    qcRequestHash,
    qcScope,
    staleVersion,
    stateInvalid,
    writeAuditEvents,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { QC_HOLD_ACTION_FIELDS, type RequestQCHoldActionSchema, type ResponseQCHoldActionDTO } from "./incoming.schema.js";
import { HOLD_ACTION_SOURCE } from "./internal/incoming-hold-action.shared.js";
import {
    TX_OPTIONS,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
    type ReplayAccess,
} from "./internal/incoming-lock.shared.js";

// QC Incoming, Isi Berita Acara: the four texts of a quality or a quantity HOLD (docs/modules/qc/form-templates/flow.md → "Change the
// texts", BR1, BR5-BR10). Lock order: Incoming, then the lot, as the signed BA upload and every correction do, so a text never changes
// after a file is active (AB2, D14). No stock and no PO coverage change, so the PO is not locked.

export type HoldActionInput = z.output<typeof RequestQCHoldActionSchema>;
/** The HOLD that the path names: a quality check (DECISION) or a quantity check (COUNT) of one Incoming. */
export type HoldActionTarget = { slug: string; type: HoldRef["type"]; hold_slug: string };
/** The answer of a change. `ba_number` names the changed HOLD for the activity log; a replay changes nothing, so it has null (S02). */
export type HoldActionResult = IncomingResult & { ba_number: string | null };

type Hold = HoldRef & { incoming_id: string; ba_number: string | null };

/** The texts come trimmed from the schema, so the same content gives the same hash (api.md → Change request). */
const textsOf = ({ root_cause, corrective_action, preventive_action, conclusion }: ResponseQCHoldActionDTO): ResponseQCHoldActionDTO =>
    ({ root_cause, corrective_action, preventive_action, conclusion });

/** The result and the lot of a saved check never change, so this read needs no lock. */
async function findHold({ slug, type, hold_slug }: HoldActionTarget): Promise<Hold> {
    const select = { id: true, lot_id: true, incoming_id: true, ba_number: true } as const;
    const check = { slug: hold_slug, lot: { incoming: { slug } } };
    const row = type === "DECISION"
        ? await prisma.qCDecision.findFirst({ where: { ...check, result: "HOLD" }, select })
        : await prisma.qCCount.findFirst({ where: { ...check, outcome: "HOLD" }, select });
    if (!row) throw qcNotFound("HOLD tidak ditemukan pada Incoming ini");
    return { type, ...row };
}

/**
 * Replaces the four Berita Acara texts of one HOLD, also after the HOLD ended (BR7). A replay of the same key returns the first
 * result before every rule below (S11). Refusals, in this order: 404 `QC_DOCUMENT_NOT_FOUND` when the Incoming has no such HOLD; 403
 * without the PO category key (`read`, and `receive` for a quantity HOLD, BR9); 400 `QC_STATE_INVALID` for a corrected HOLD or receipt
 * (BR8); 409 `QC_HOLD_ACTION_LOCKED` with an active signed file (BR6); 409 `STALE_VERSION` for another lot version (D12); 400
 * `QC_HOLD_ACTION_UNCHANGED` when no text changes. 409 `IDEMPOTENCY_CONFLICT` for the same key with another request.
 */
export const changeHoldAction = async (target: HoldActionTarget, data: HoldActionInput, actor: QCActor): Promise<HoldActionResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_HOLD_ACTION", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ ...target, expected_lot_version: data.expected_lot_version, ...textsOf(data) }),
    };
    const access: ReplayAccess = { actor, action: target.type === "COUNT" ? "receive" : "read" };
    const replay = await storedReplay(prisma, idempotency, access);
    if (replay) return { ...replay, ba_number: null };
    const hold = await findHold(target);
    const result = await settleMutation(prisma, idempotency, access, () =>
        prisma.$transaction((tx) => saveTexts(tx, { hold, data, access, idempotency }), TX_OPTIONS));
    return { ...result, ba_number: result.replayed ? null : hold.ba_number };
};

async function saveTexts(
    tx: QCClient, { hold, data, access, idempotency }: { hold: Hold; data: HoldActionInput; access: ReplayAccess; idempotency: QCIdempotency },
): Promise<Outcome> {
    const { actor } = access;
    const [lot] = await lockLotsWithIncomings(tx, [hold.lot_id]);
    if (!lot) throw qcNotFound("Lot tidak ditemukan");
    // A concurrent identical request that committed first makes a replay, not a refusal (L232).
    const concurrent = await findQcReplay(tx, idempotency);
    if (concurrent?.incoming_id) return null;
    const { po } = await tx.qCIncoming.findUniqueOrThrow({
        where: { id: hold.incoming_id }, select: { po: { select: { supplier: { select: { is_fragrance: true, source: true } } } } },
    });
    assertPurchaseCategory(actor, po.supplier, access.action);
    if (await isCorrectedHold(tx, hold)) throw stateInvalid("HOLD atau penerimaan lot sudah dikoreksi. Isi Berita Acara tidak dapat diubah.");
    if (await countActiveHoldFiles(tx, hold) > 0) {
        throw new ConflictError("Isi Berita Acara terkunci karena BA bertanda tangan sudah diunggah", "QC_HOLD_ACTION_LOCKED");
    }
    if (lot.version !== data.expected_lot_version) throw staleVersion();

    const owner = holdOwnerFk(hold);
    const current = await tx.qCHoldAction.findFirst({ where: owner, orderBy: { revision: "desc" } });
    if (QC_HOLD_ACTION_FIELDS.every((field) => data[field] === (current?.[field] ?? null))) {
        throw new BadRequestError("Tidak ada isi Berita Acara yang berubah", "QC_HOLD_ACTION_UNCHANGED");
    }
    const saved = await tx.qCHoldAction.create({
        data: {
            slug: `qcha-${crypto.randomUUID()}`, ...owner, revision: (current?.revision ?? 0) + 1, ...textsOf(data),
            // The time after the lock, and never earlier than the revision before it, so a wrong clock of a host cannot change the
            // order in one HOLD. The column has no default (data.md → Reads).
            changed_by: actor.email, changed_by_id: actor.id, changed_at: new Date(Math.max(Date.now(), current?.changed_at.getTime() ?? 0)),
        },
        select: { id: true, revision: true },
    });
    // The signed BA upload sends the lot version of its opening, so it refuses texts that it did not show (AB7).
    await tx.qCLot.update({ where: { id: lot.id }, data: { version: { increment: 1 } } });
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_UPDATED",
        owner: { incoming_id: hold.incoming_id },
        actor,
        lot_id: lot.id,
        idempotency,
        source_type: HOLD_ACTION_SOURCE,
        source_id: saved.id,
        payload: { kind: "HOLD_ACTION", ba_number: hold.ba_number, revision: saved.revision },
    }]);
    return storeResult(tx, idempotency, hold.incoming_id);
}
