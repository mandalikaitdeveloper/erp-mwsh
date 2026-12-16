import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { entryRecommendation, needsDeviationReason, sumDefects, type DecisionLot } from "@erp/shared/qc/incoming/decision-calculation";
import type { ParamQCDefectPhotoDTO, RequestQCIncomingDecisionSchema, ResponseQCDefectPhotoLinkDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { presignedFileLink } from "../../../../lib/file-link.js";
import { createRejectFollowups } from "../../purchase/internal/reject-followup.shared.js";
import { destinationKind } from "../internal/goods-issue.shared.js";
import { effectiveLotUnit } from "../internal/lot-unit.shared.js";
import {
    assertFgWholeQuantities,
    assertPermission,
    assertPurchaseCategory,
    findQcReplay,
    insufficientBalance,
    nextQcNumbers,
    qcNotFound,
    qcRequestHash,
    qcScope,
    refreshIncomingStatuses,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    toQty,
    writeAuditEvents,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { computeSamplingPlan } from "../internal/sampling-plan.calc.utils.js";
import { readPublishedSamplingStandard, toSamplingPlanStandard } from "../internal/sampling-standard.shared.js";
import { discardArrivalObjects } from "./internal/incoming-arrival-files.shared.js";
import { lockPurchaseOrder } from "./internal/incoming-arrival.shared.js";
import {
    checkDecisionPhotos,
    createDefects,
    readDecisionPhotos,
    storeDecisionPhotos,
    type DecisionPhoto,
    type StoredDecisionPhoto,
} from "./internal/incoming-decision-photos.shared.js";
import { applyDecidedQuantity, postDecidedStock, postDecisionSamples } from "./internal/incoming-decision-posting.shared.js";
import { assertDecisionRules, assertHoldDecidable, loadDecisionHistory, planDecision } from "./internal/incoming-decision-rules.shared.js";
import { sampledQuantity } from "./internal/incoming-decision-view.shared.js";
import {
    TX_OPTIONS,
    findIncomingIdentity,
    lockIncoming,
    lockIncomingLots,
    settleMutation,
    storeResult,
    storedReplay,
    type IncomingResult,
    type Outcome,
} from "./internal/incoming-lock.shared.js";
import type { QueryQCIncomingSamplingPlansDTO, ResponseQCIncomingSamplingPlansDTO } from "./incoming.schema.js";

// QC Incoming, decision part: the quality decision of the lots (Keputusan Kualitas) and the plans of a chosen sampling
// version. The decision correction stands in internal/incoming-decision-correction.shared.ts. Lock order: incoming.service.ts.

/** The payload of the shared contract (H01), and the new files of the multipart part `photos` in their order. */
export type DecideIncomingInput = z.output<typeof RequestQCIncomingDecisionSchema> & { photos?: File[] };

// ─── Plans of a chosen version (sampling-standard-simplify api.md, BR12) ──────

/**
 * The Incoming with only what the plans of a chosen version need: the supplier of its PO for the category grant, and
 * per item the unit sources and the decidable lots of "Keputusan Kualitas" (active, counted, HOLD above 0), in the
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
                where: {
                    receive_corrections: { none: {} }, counted_at: { not: null }, hold_qty: { gt: 0 },
                    // BR44: a later decision keeps the plan of the first one, so its lot has no version choice.
                    decisions: { none: { corrections: { none: {} }, defect_qty: { not: null } } },
                },
                orderBy: { lot_code: "asc" },
                select: {
                    slug: true, accepted_qty: true, hold_qty: true,
                    decisions: { where: { corrections: { none: {} } }, select: { defect_qty: true, sample_decision_id: true } },
                },
            },
        },
    },
} satisfies Prisma.QCIncomingSelect;

/**
 * "Keputusan Kualitas" with a chosen version (BR12, AC14): the live plan of each decidable lot from one PUBLISHED
 * version, at the default level of that version, with its `plan_key`. The calculation is the one of the detail and the
 * decision (flow.md → Main flow — decision with a chosen version), so the default version gives the keys of the detail.
 * Two reads, one statement per table and none per lot (D09): the Incoming with its decidable lots and their units, then
 * the version with its matrix. Throws 404 QC_DOCUMENT_NOT_FOUND, 403 without the PO category grant, 404
 * SAMPLING_STANDARD_NOT_FOUND, and 409 SAMPLING_STANDARD_NOT_PUBLISHED.
 */
export const samplingPlans = async (slug: string, query: QueryQCIncomingSamplingPlansDTO, actor: QCActor): Promise<ResponseQCIncomingSamplingPlansDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({ where: { slug }, select: samplingPlanLotsSelect });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, "read");
    const version = await readPublishedSamplingStandard(prisma, query.standard);
    const standard = toSamplingPlanStandard(version);
    return {
        standard: { slug: version.slug, version_number: standard.version_number, name: version.name, is_default: version.is_default },
        lots: incoming.items.flatMap((item) => {
            const unit = effectiveLotUnit(item);
            return item.lots.map((lot) => ({
                lot_slug: lot.slug,
                sampling_plan: computeSamplingPlan({ unit, quantity: sampledQuantity(lot, lot.decisions).toFixed(2), is_counted: true }, standard),
            }));
        }),
    };
};

// ─── Photo of a baris cacat (lot-inspection api.md, AB12) ────────────────────
/** A short-lived link of one photo. 404 for a photo of another Incoming, 403 without the PO category read key. */
export const defectPhotoLink = async ({ slug, photoSlug }: ParamQCDefectPhotoDTO, actor: QCActor): Promise<ResponseQCDefectPhotoLinkDTO> => {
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

// ─── Quality decision of a lot (lot-inspection api.md → Decision request) ─────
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
 * Saves the decision of one counted lot with its baris cacat and photos. The server computes Jumlah cacat, the plan, and the
 * recommendation from the locked rows (S10). The photos are stored before the transaction. A refusal, a replay, or a failed
 * write deletes them again (flow.md → Save a decision).
 */
export const recordDecisions = async (slug: string, data: DecideIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const item = data.decision_items[0]!;
    const defects = item.defects ?? [];
    checkDecisionPhotos(defects, data.photos ?? []);
    // BR12, AB1: an item that names its version needs the choose key. The key check runs before any read or write.
    if (item.sampling_standard_slug !== undefined) assertPermission(actor, PERMISSIONS.qc.incomingSamplingChoose);
    // BR55: each sample is a Goods Issue, so it needs the key of the Goods Issue screen too.
    if ((item.samples ?? []).length > 0) assertPermission(actor, PERMISSIONS.qc.issueWrite);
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
        prisma.$transaction((tx) => decideLot(tx, { identity, data, item, stored, actor, idempotency }), TX_OPTIONS),
    ).catch(async (error: unknown) => {
        await discardArrivalObjects(stored.map((photo) => photo.key));
        throw error;
    });
    if (result.replayed) await discardArrivalObjects(stored.map((photo) => photo.key));
    return result;
};

type DecideContext = {
    identity: { id: string; po_id: string };
    data: DecideIncomingInput;
    item: DecisionItem;
    stored: readonly StoredDecisionPhoto[];
    actor: QCActor;
    idempotency: QCIdempotency;
};

async function decideLot(tx: QCClient, { identity, data, item, stored, actor, idempotency }: DecideContext): Promise<Outcome> {
    // A REJECT creates a follow-up of the PO, so the PO row lock comes first (plan N2, D14).
    const po = await lockPurchaseOrder(tx, identity.po_id);
    assertPurchaseCategory(actor, po, "read");
    const incoming = await lockIncoming(tx, identity.id);
    const concurrent = await findQcReplay(tx, idempotency);
    if (concurrent?.incoming_id) return null;
    if (incoming.status === "AWAITING_RECEIPT" || incoming.status === "CANCELLED") throw stateInvalid("Incoming belum diterima atau sudah dibatalkan");
    if (incoming.version !== data.expected_version) throw staleVersion();
    const lot = (await lockIncomingLots(tx, incoming.id, [item])).get(item.lot_slug)!;
    if (lot.counted_at === null) throw stateInvalid(`Lot ${lot.lot_code} belum selesai dihitung`);
    const good = new Prisma.Decimal(item.good_qty ?? 0);
    const reject = new Prisma.Decimal(item.reject_qty ?? 0);
    const samples = item.samples ?? [];
    assertFgWholeQuantities(destinationKind(lot), [good, reject, ...samples.map((sample) => sample.qty)]);
    if (good.plus(reject).gt(lot.hold_qty)) throw insufficientBalance(`Keputusan lot ${lot.lot_code} melebihi jumlah yang belum diputuskan`);

    const history = await loadDecisionHistory(tx, lot.id);
    await assertHoldDecidable(tx, lot, history, item.result);
    const { active, row: plan } = await planDecision(tx, lot, history, item);
    const defects = item.defects ?? [];
    const decisionLot: DecisionLot = { lot_qty: toQty(lot.accepted_qty), undecided_qty: toQty(lot.hold_qty), decisions: history.decisions, plan };
    assertDecisionRules(item, decisionLot);
    const ownSample = history.sample ? null : { defect_qty: sumDefects(defects, "SAMPLE"), recommendation: entryRecommendation(decisionLot, defects) };

    const occurredOn = serverBusinessDate();
    // BR39, BR51: a HOLD moves no stock. It keeps the undecided quantity that its Berita Acara names.
    const hold = item.result === "HOLD" ? { held_qty: lot.hold_qty, ba_number: (await nextQcNumbers(tx, "BAH"))[0]! } : null;
    const sampleNumbers = samples.length > 0 ? await nextQcNumbers(tx, "QCG", samples.length) : [];
    const postingGroupId = hold ? null : crypto.randomUUID();
    const fgs = postingGroupId && await postDecidedStock(tx, lot, { good, reject }, {
        period: occurredOn.period, posting_group_id: postingGroupId, actor: actor.email, reason: "QC quality decision",
    });
    const decision = await tx.qCDecision.create({
        data: {
            slug: `qcd-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            lot_id: lot.id,
            result: item.result,
            good_qty: good,
            reject_qty: reject,
            ...hold,
            ...(ownSample ?? { sample_decision_id: history.sample!.id }),
            // A reason that no rule asks for is not stored, so "against the recommendation" is never shown by mistake.
            deviation_reason: needsDeviationReason(item, decisionLot) ? item.deviation_reason! : null,
            notes: item.notes || null,
            posting_group_id: postingGroupId,
            occurred_on: occurredOn.date,
            created_by: actor.email,
            created_by_id: actor.id,
        },
        select: { id: true, lot_id: true },
    });
    if (plan) await tx.qCDecisionSamplingPlan.create({ data: { ...plan, decision_id: decision.id } });
    await createDefects(tx, decision, defects, stored);
    // BR6, BR18: a REJECT of a COUNT or DIRECT incoming waits for Purchasing. A LEGACY incoming keeps today's behavior (BR12).
    if (reject.gt(0) && incoming.coverage_rule !== "LEGACY") {
        await createRejectFollowups(tx, [{ po_id: po.id, po_item_id: lot.po_item_id, qc_lot_id: lot.id, qc_decision_id: decision.id, reject_qty: reject }]);
    }
    const decidedLot = await applyDecidedQuantity(tx, lot, { good, reject });
    await postDecisionSamples(tx, decidedLot, samples, { numbers: sampleNumbers, decision_id: decision.id, occurredOn, actor });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_DECIDED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_DECISION", source_id: decision.id, posting_group_id: postingGroupId,
        payload: {
            good_qty: good.toFixed(2), reject_qty: reject.toFixed(2),
            ...(hold && { held_qty: hold.held_qty.toFixed(2), ba_number: hold.ba_number }),
            ...(ownSample && { defect_qty: new Prisma.Decimal(ownSample.defect_qty).toFixed(2) }),
            ...(fgs && fgs),
        },
    }]);
    return storeResult(tx, idempotency, incoming.id, { active });
}
