import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { activeDecisions, decisionsBeforeRecheck, entryRecommendation, needsDeviationReason, type QualityCheckEntry } from "@erp/shared/qc/incoming/decision-calculation";
import { QC_DECISION_MAX_PHOTOS, type RequestQCIncomingDecisionSchema, type ResponseQCDefectPhotoLinkDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { presignedFileLink } from "../../../../lib/file-link.js";
import { destinationKind } from "../internal/goods-issue.shared.js";
import { effectiveLotUnit } from "../internal/lot-unit.shared.js";
import {
    assertFgWholeQuantities,
    assertPermission,
    assertPurchaseCategory,
    nextBaNumber,
    qcNotFound,
    qcRequestHash,
    qcScope,
    refreshIncomingStatuses,
    serverBusinessDate,
    stateInvalid,
    ZERO,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { computeSamplingPlan } from "../internal/sampling-plan.calc.utils.js";
import { readPublishedSamplingStandard, toSamplingPlanStandard } from "../internal/sampling-standard.shared.js";
import { discardArrivalObjects } from "./internal/incoming-arrival-files.shared.js";
import {
    assertDecisionPhotoRules,
    checkDecisionPhotos,
    createDefects,
    readDecisionPhotos,
    storeDecisionPhotos,
    type DecisionPhoto,
    type StoredDecisionPhoto,
} from "./internal/incoming-decision-photos.shared.js";
import { storeDecision } from "./internal/incoming-decision-posting.shared.js";
import { assertCheckAllowed, assertCheckRules, assertLotBatch, historyBeforeRecheck, loadDecisionHistory, planDecision, toDecisionLot } from "./internal/incoming-decision-rules.shared.js";
import { planQuantity } from "./internal/incoming-decision-view.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockDecidableLot,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
} from "./internal/incoming-lock.shared.js";
import type { QueryQCIncomingSamplingPlansDTO, ResponseQCDecisionPhotoLinksDTO, ResponseQCIncomingSamplingPlansDTO } from "./incoming.schema.js";

// QC Incoming, decision part: the quality check of the lots (Cek Kualitas) and the plans of a chosen sampling version. The final
// decision stands in incoming.final-decision.service.ts, and the decision correction in
// internal/incoming-decision-correction.shared.ts. Lock order: incoming.service.ts.

/** The payload of the shared contract (H01), and the new files of the multipart part `photos` in their order. */
export type DecideIncomingInput = z.output<typeof RequestQCIncomingDecisionSchema> & { photos?: File[] };

// ─── Plans of a chosen version (sampling-standard-simplify api.md, BR12) ──────

/**
 * The Incoming with only what the plans of a chosen version need: the supplier of its PO for the category grant, and
 * per item the unit sources and the decidable lots of "Cek Kualitas" (active, HOLD above 0, counted or not), in the
 * order of the detail.
 */
const samplingPlanLotsSelect = {
    po: { select: { supplier: { select: { source: true, is_fragrance: true } } } },
    items: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        select: {
            uom_snapshot: true,
            po_item: { select: { rm: { select: { unit: { select: { name: true } } } } } },
            lots: {
                where: { receive_corrections: { none: {} }, hold_qty: { gt: 0 } },
                orderBy: { lot_code: "asc" },
                select: {
                    slug: true, counted_at: true, received_qty: true, accepted_qty: true, hold_qty: true,
                    decisions: {
                        where: { corrections: { none: {} } }, orderBy: [{ created_at: "asc" }, { id: "asc" }],
                        select: { result: true, defect_qty: true, sample_decision_id: true },
                    },
                },
            },
        },
    },
} satisfies Prisma.QCIncomingSelect;

/**
 * "Cek Kualitas" with a chosen version (BR12, AC14): the live plan of each decidable lot from one PUBLISHED
 * version, at the default level of that version, with its `plan_key`. The calculation is the one of the detail and the
 * decision (flow.md → Main flow — decision with a chosen version), so the default version gives the keys of the detail.
 * `purpose` SPECIAL gives the plans of a special test (special-test BR5, BR7): the mark "Default Uji Khusus" in place of the
 * default mark and the special key (plan N5), so the Default Uji Khusus gives the `special_plan` keys of the detail.
 * Two reads, one statement per table and none per lot (D09): the Incoming with its decidable lots and their units, then
 * the version with its matrix. Throws 404 QC_DOCUMENT_NOT_FOUND, 403 without the PO category grant, 404
 * SAMPLING_STANDARD_NOT_FOUND, and 409 SAMPLING_STANDARD_NOT_PUBLISHED.
 */
export const samplingPlans = async (slug: string, query: QueryQCIncomingSamplingPlansDTO, actor: QCActor): Promise<ResponseQCIncomingSamplingPlansDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({ where: { slug }, select: samplingPlanLotsSelect });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, "read");
    const version = await readPublishedSamplingStandard(prisma, query.standard);
    const purpose = query.purpose ?? "VISUAL";
    // The visual answer stays the answer of today (H06): only a special one shows the mark.
    const mark = purpose === "SPECIAL" ? { is_special_default: version.is_special_default } : {};
    const standard = { ...toSamplingPlanStandard(version), ...mark };
    return {
        standard: { slug: version.slug, version_number: standard.version_number, name: version.name, is_default: version.is_default, ...mark },
        lots: incoming.items.flatMap((item) => {
            const unit = effectiveLotUnit(item);
            return item.lots.flatMap((lot) => {
                const active = activeDecisions(lot.decisions);
                // A held lot can start a new check (final-decision BR34). BR44: a later decision keeps the plan of the first one, so its lot has no version choice.
                const before = decisionsBeforeRecheck(active) ?? active;
                if (before.some((decision) => decision.defect_qty !== null)) return [];
                return [{ lot_slug: lot.slug, sampling_plan: computeSamplingPlan({ unit, ...planQuantity(lot, before) }, standard, purpose) }];
            });
        }),
    };
};

// ─── Photo of a baris cacat (lot-inspection api.md, AB12) ────────────────────
/** A short-lived link of one photo. 404 for a photo of another Incoming, 403 without the PO category read key. */
export const defectPhotoLink = async (slug: string, photoSlug: string, actor: QCActor): Promise<ResponseQCDefectPhotoLinkDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({ where: { slug }, select: { id: true, po: { select: { supplier: { select: { source: true, is_fragrance: true } } } } } });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, "read");
    const photo = await prisma.qCDecisionDefectPhoto.findFirst({
        where: { slug: photoSlug, defect: { decision: { incoming_id: incoming.id } } },
        select: { file_key: true, original_name: true },
    });
    if (!photo) throw qcNotFound("Foto tidak ditemukan");
    return presignedFileLink(photo);
};

/**
 * The short-lived links of every photo of one decision of the Incoming, in line and photo order (final-decision BR52). The BA print
 * asks the decision whose lines it prints. One Incoming read, one photo read (at most 31 rows), and a decision read only when no photo is found;
 * each link is signed locally (D09). 404 for a decision of another Incoming (AB24), 403 without the PO category read key.
 */
export const decisionPhotoLinks = async (slug: string, decisionSlug: string, actor: QCActor): Promise<ResponseQCDecisionPhotoLinksDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({ where: { slug }, select: { id: true, po: { select: { supplier: { select: { source: true, is_fragrance: true } } } } } });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, "read");
    const decision = { slug: decisionSlug, incoming_id: incoming.id };
    const photos = await prisma.qCDecisionDefectPhoto.findMany({
        where: { defect: { decision } },
        orderBy: [{ defect: { position: "asc" } }, { position: "asc" }],
        select: { slug: true, file_key: true, original_name: true },
        // S22: a decision has at most 30 photos (the structural limit); one more row shows broken data, refused before any presign.
        take: QC_DECISION_MAX_PHOTOS + 1,
    });
    if (photos.length > QC_DECISION_MAX_PHOTOS) throw stateInvalid(`Keputusan ini punya lebih dari ${QC_DECISION_MAX_PHOTOS} foto`);
    if (photos.length === 0 && (await prisma.qCDecision.count({ where: decision })) === 0) throw qcNotFound("Keputusan tidak ditemukan");
    return { photos: photos.map((photo) => ({ slug: photo.slug, ...presignedFileLink(photo) })) };
};

// ─── Quality check of a lot (final-decision api.md → Quality check item) ──────
type DecisionItem = DecideIncomingInput["decision_items"][number];

/** Every field of the item and each photo: the same key with other content is a conflict (S11). */
const decisionHash = (slug: string, data: DecideIncomingInput, item: DecisionItem, photos: readonly DecisionPhoto[]) => qcRequestHash({
    slug,
    expected_version: data.expected_version,
    item: JSON.parse(JSON.stringify(item)),
    photos: photos.map(({ name, mime, size, sha256 }) => ({ name, mime, size, sha256 })),
});

/** The PO category grant, checked before a file is read (api.md → Order of work, step 2). */
async function assertDecisionCategory(poId: string, actor: QCActor): Promise<void> {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, select: { supplier: { select: { is_fragrance: true, source: true } } } });
    if (!po) throw qcNotFound("PO tidak ditemukan");
    assertPurchaseCategory(actor, po.supplier, "read");
}

/**
 * Saves the quality check of one lot with its baris reject and photos. The server computes the plan, the recommendation, and
 * the source of each line from the locked rows (S10). The photos are stored before the transaction. A refusal, a replay, or a failed
 * write deletes them again (lot-inspection flow.md → Save a decision).
 */
export const recordDecisions = async (slug: string, data: DecideIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const item = data.decision_items[0]!;
    checkDecisionPhotos(item.defects ?? [], data.photos ?? []);
    // BR12, AB1: an item that names its version needs the choose key. The key check runs before any read or write.
    if (item.sampling_standard_slug !== undefined) assertPermission(actor, PERMISSIONS.qc.incomingSamplingChoose);
    // final-decision BR36: the rejection of the whole lot is a final decision.
    if (item.result === "REJECT_LOT") assertPermission(actor, PERMISSIONS.qc.incomingRelease);
    const identity = await findIncomingIdentity(prisma, slug);
    await assertDecisionCategory(identity.po_id, actor);
    const photos = await readDecisionPhotos(data.photos ?? []);
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_INCOMING_DECIDE", actor.id),
        key: data.idempotency_key,
        hash: decisionHash(slug, data, item, photos),
    };
    const replay = await storedReplay(prisma, idempotency, { actor, action: "read" });
    if (replay) return replay;
    const stored = await storeDecisionPhotos(identity.id, photos);

    const result = await settleMutation(prisma, idempotency, { actor, action: "read" }, () =>
        prisma.$transaction((tx) => checkLot(tx, { identity, data, item, stored, actor, idempotency }), TX_OPTIONS),
    ).catch(async (error: unknown) => {
        await discardArrivalObjects(stored.map((photo) => photo.key));
        throw error;
    });
    if (result.replayed) await discardArrivalObjects(stored.map((photo) => photo.key));
    return result;
};

type CheckContext = {
    identity: { id: string; po_id: string };
    data: DecideIncomingInput;
    item: DecisionItem;
    stored: readonly StoredDecisionPhoto[];
    actor: QCActor;
    idempotency: QCIdempotency;
};

async function checkLot(tx: QCClient, { identity, data, item, stored, actor, idempotency }: CheckContext): Promise<Outcome> {
    const locked = await lockDecidableLot(tx, { identity, expected_version: data.expected_version, item, actor, idempotency });
    if (!locked) return null;
    // After the replay read under the locks: a resend of an older request replays instead (final-decision BR50, BR53, AB26).
    assertDecisionPhotoRules(item);
    const { lot } = locked;
    const defects = item.defects ?? [];
    const entry: QualityCheckEntry = { result: item.result, total_reject_qty: item.total_reject_qty ?? 0, defects, deviation_reason: item.deviation_reason };
    assertFgWholeQuantities(destinationKind(lot), [entry.total_reject_qty, ...defects.map((defect) => defect.defect_qty)], ["decision_items", 0, "total_reject_qty"]);

    const loaded = await loadDecisionHistory(tx, lot.id);
    // BR34: a check of a held lot that names its plan takes a new sample, so it replaces the HOLD. Without a plan it follows the HOLD.
    const restarted = item.sampling_plan_key !== undefined && item.result !== "REJECT_LOT" ? historyBeforeRecheck(loaded) : undefined;
    assertCheckAllowed(lot, loaded, item.result, restarted !== undefined);
    // final-decision BR43: the rejection of the whole lot is a final decision, so it needs the batch before any posting.
    if (item.result === "REJECT_LOT") assertLotBatch(lot);
    // BR36: without a new sample the Release overrules the HOLD, so it needs the release key. A new check only ends the check.
    if (item.result === "RELEASED" && !restarted && loaded.decisions.at(-1)?.result === "HOLD") assertPermission(actor, PERMISSIONS.qc.incomingRelease);
    const history = restarted ?? loaded;
    const { active, row: plan } = await planDecision(tx, lot, history, item);
    const decisionLot = toDecisionLot(lot, history, plan);
    assertCheckRules(entry, decisionLot);

    const occurredOn = serverBusinessDate();
    const decision = await storeDecision(tx, { ...locked, occurredOn, actor, idempotency }, {
        // BR13: the rejection of the lot is its final decision. No GOOD is left for a sample or for a warehouse.
        result: item.result === "REJECT_LOT" ? "DECIDED" : item.result,
        quantity: { good: ZERO, reject: item.result === "REJECT_LOT" ? lot.hold_qty : ZERO },
        // A HOLD moves no stock. It keeps the undecided quantity that its Berita Acara names (lot-inspection BR51).
        hold: item.result === "HOLD" ? { held_qty: lot.hold_qty, ba_number: await nextBaNumber(tx, "BAH", occurredOn.value) } : undefined,
        sample: history.sample
            ? { sample_decision_id: history.sample.id }
            : { defect_qty: entry.total_reject_qty, recommendation: entryRecommendation(decisionLot, entry.total_reject_qty) },
        // A reason that no rule asks for is not stored, so "against the recommendation" is never shown by mistake.
        deviation_reason: needsDeviationReason(entry, decisionLot) ? item.deviation_reason : null,
        notes: item.notes,
        plan,
    });
    // BR44, BR47: the lines of the first check are the cacat sampel, and the ones after it are the cacat sortir.
    await createDefects(tx, { id: decision.id, lot_id: lot.id }, history.sample ? "SORTING" : "SAMPLE", defects, stored);
    await refreshIncomingStatuses(tx, [locked.incoming.id]);
    return storeResult(tx, idempotency, locked.incoming.id, { active });
}
