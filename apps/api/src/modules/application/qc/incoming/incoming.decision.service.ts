import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { entryRecommendation, needsDeviationReason, sumDefects, type DecisionLot } from "@erp/shared/qc/incoming/decision-calculation";
import type { RequestQCIncomingDecisionSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { lockStockWarehouse, postStockEntries } from "../../../../lib/stock-ledger.js";
import { createRejectFollowups } from "../../purchase/internal/reject-followup.shared.js";
import { postDirectStock } from "../internal/direct-stock.shared.js";
import { destinationKind, destinationTargets, ledgerEntry } from "../internal/goods-issue.shared.js";
import { effectiveLotUnit } from "../internal/lot-unit.shared.js";
import {
    assertFgWholeQuantities,
    assertPermission,
    assertPurchaseCategory,
    findQcReplay,
    insufficientBalance,
    qcNotFound,
    qcRequestHash,
    qcScope,
    refreshIncomingStatuses,
    serverBusinessDate,
    staleVersion,
    stateInvalid,
    toQty,
    writeAuditEvents,
    type LockedLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { computeSamplingPlan } from "../internal/sampling-plan.calc.utils.js";
import { readPublishedSamplingStandard, toSamplingPlanStandard } from "../internal/sampling-standard.shared.js";
import { discardArrivalObjects } from "./internal/incoming-arrival-files.shared.js";
import { invalidQcWarehouse, lockPurchaseOrder } from "./internal/incoming-arrival.shared.js";
import {
    checkDecisionPhotos,
    createDefects,
    readDecisionPhotos,
    storeDecisionPhotos,
    type DecisionPhoto,
    type StoredDecisionPhoto,
} from "./internal/incoming-decision-photos.shared.js";
import { assertDecisionRules, loadDecisionHistory, planDecision } from "./internal/incoming-decision-rules.shared.js";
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
                where: { receive_corrections: { none: {} }, counted_at: { not: null }, hold_qty: { gt: 0 } },
                orderBy: { lot_code: "asc" },
                select: { slug: true, accepted_qty: true },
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
                sampling_plan: computeSamplingPlan({ unit, quantity: lot.accepted_qty.toFixed(2), is_counted: true }, standard),
            }));
        }),
    };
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

/** Moves the decided quantity at the place of the lot (lot-release BR3, BR5). `good` and `reject` leave the undecided quantity. */
async function postDecision(
    tx: QCClient, lot: LockedLot, { good, reject }: { good: Prisma.Decimal; reject: Prisma.Decimal }, context: { period: Date; posting_group_id: string; actor: string },
): Promise<void> {
    const ledger = { posting_group_id: context.posting_group_id, actor: context.actor, reason: "QC quality decision" };
    const targets = await destinationTargets(tx, [lot]);
    if (targets.size === 0 && (await lockStockWarehouse(tx, lot.qc_warehouse_id)) !== "QC_INCOMING") throw invalidQcWarehouse();
    const entry = (condition: "GOOD" | "HOLD" | "REJECT", delta: Prisma.Decimal) => ledgerEntry(lot, condition, context.period, delta, targets);
    if (targets.size > 0) {
        // Part B (BR18): the goods are GOOD at the destination since the receive, so only the rejected part moves.
        if (reject.gt(0)) await postDirectStock(tx, [entry("GOOD", reject.negated()), entry("REJECT", reject)], ledger);
        return;
    }
    await postStockEntries(tx, [
        entry("HOLD", good.plus(reject).negated()),
        ...(good.gt(0) ? [entry("GOOD", good)] : []),
        ...(reject.gt(0) ? [entry("REJECT", reject)] : []),
    ], ledger);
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
    if (item.result === "HOLD") throw stateInvalid("Keputusan HOLD belum tersedia");
    if ((item.samples ?? []).length > 0) throw stateInvalid("Permintaan sampel belum tersedia");
    const good = new Prisma.Decimal(item.good_qty ?? 0);
    const reject = new Prisma.Decimal(item.reject_qty ?? 0);
    assertFgWholeQuantities(destinationKind(lot), [good, reject]);
    if (good.plus(reject).gt(lot.hold_qty)) throw insufficientBalance(`Keputusan lot ${lot.lot_code} melebihi jumlah yang belum diputuskan`);

    const history = await loadDecisionHistory(tx, lot.id);
    const { active, row: plan } = await planDecision(tx, lot, history, item);
    const defects = item.defects ?? [];
    const decisionLot: DecisionLot = { lot_qty: toQty(lot.accepted_qty), undecided_qty: toQty(lot.hold_qty), decisions: history.decisions, plan };
    assertDecisionRules(item, decisionLot);
    const ownSample = history.sample ? null : { defect_qty: sumDefects(defects, "SAMPLE"), recommendation: entryRecommendation(decisionLot, defects) };

    const occurredOn = serverBusinessDate();
    const postingGroupId = crypto.randomUUID();
    await postDecision(tx, lot, { good, reject }, { period: occurredOn.period, posting_group_id: postingGroupId, actor: actor.email });
    const decision = await tx.qCDecision.create({
        data: {
            slug: `qcd-${crypto.randomUUID()}`,
            incoming_id: incoming.id,
            lot_id: lot.id,
            result: item.result,
            good_qty: good,
            reject_qty: reject,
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
    await tx.qCLot.update({
        where: { id: lot.id },
        data: {
            hold_qty: { decrement: good.plus(reject) }, good_qty: { increment: good }, reject_qty: { increment: reject }, version: { increment: 1 },
        },
    });
    await refreshIncomingStatuses(tx, [incoming.id]);
    await writeAuditEvents(tx, [{
        event_type: "INCOMING_DECIDED", owner: { incoming_id: incoming.id }, actor, lot_id: lot.id, idempotency,
        source_type: "QC_DECISION", source_id: decision.id, posting_group_id: postingGroupId,
        payload: { good_qty: good.toFixed(2), reject_qty: reject.toFixed(2), ...(ownSample && { defect_qty: new Prisma.Decimal(ownSample.defect_qty).toFixed(2) }) },
    }]);
    return storeResult(tx, idempotency, incoming.id, { active });
}
