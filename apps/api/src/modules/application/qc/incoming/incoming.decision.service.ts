import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import {
    activeDecisions,
    decisionsBeforeRecheck,
    entryRecommendation,
    needsDeviationReason,
    recommendDecision,
    type QualityCheckEntry,
    type SpecialTestCheck,
} from "@erp/shared/qc/incoming/decision-calculation";
import { QC_DECISION_MAX_PHOTOS, type RequestQCIncomingDecisionSchema, type ResponseQCDefectPhotoLinkDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import type { QCSpecialTestBlockerDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { ValidationError } from "../../../../lib/errors.js";
import { presignedFileLink } from "../../../../lib/file-link.js";
import {
    assertPermission,
    assertQcCategory,
    nextBaNumber,
    qcItemLineSelect,
    qcNotFound,
    qcRequestHash,
    qcScope,
    refreshIncomingStatuses,
    serverBusinessDate,
    stateInvalid,
    ZERO,
    type LockedItemLot,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { readWaitingIssues } from "../internal/recheck-issue.shared.js";
import { computeSamplingPlan } from "../internal/sampling-plan.calc.utils.js";
import { readPublishedSamplingStandard, toSamplingPlanStandard } from "../internal/sampling-standard.shared.js";
import { discardArrivalObjects } from "./internal/incoming-arrival-files.shared.js";
import {
    assertDecisionPhotoRules,
    checkDecisionPhotos,
    createDefects,
    exceedsPhotoLimits,
    readDecisionPhotos,
    storeDecisionPhotos,
    type DecisionPhoto,
    type StoredDecisionPhoto,
} from "./internal/incoming-decision-photos.shared.js";
import { postSpecialTestIssues, storeDecision } from "./internal/incoming-decision-posting.shared.js";
import {
    assertCheckAllowed,
    assertCheckRules,
    assertFullSortOffered,
    assertItemUnitQuantities,
    assertLotBatch,
    assertSortResultAllowed,
    assertSpecialSamplesFit,
    assertSpecialTestsAllowed,
    historyBeforeRecheck,
    loadDecisionHistory,
    planDecision,
    toDecisionLot,
    waitsForSort,
    type PlannedSpecialTest,
} from "./internal/incoming-decision-rules.shared.js";
import { planInput } from "./internal/incoming-decision-view.shared.js";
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
            // BR16: the units come from the PO line by id (line unit, item unit, frozen factor), not from a text snapshot.
            po_item: { select: qcItemLineSelect },
            lots: {
                where: { receive_corrections: { none: {} }, hold_qty: { gt: 0 } },
                orderBy: { lot_code: "asc" },
                select: {
                    id: true, slug: true, counted_at: true, received_qty: true, accepted_qty: true, hold_qty: true,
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
 * One statement per table and none per lot (D09): the Incoming with its decidable lots and their units, the version with its matrix, and
 * the waiting issues of a "Cek ulang" (full-inspection BR19). Throws 404 QC_DOCUMENT_NOT_FOUND, 403 without the PO category grant, 404
 * SAMPLING_STANDARD_NOT_FOUND, and 409 SAMPLING_STANDARD_NOT_PUBLISHED.
 */
export const samplingPlans = async (slug: string, query: QueryQCIncomingSamplingPlansDTO, actor: QCActor): Promise<ResponseQCIncomingSamplingPlansDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({ where: { slug }, select: samplingPlanLotsSelect });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertQcCategory(actor, incoming.po.supplier, "read");
    const version = await readPublishedSamplingStandard(prisma, query.standard);
    const purpose = query.purpose ?? "VISUAL";
    // The visual answer stays the answer of today (H06): only a special one shows the mark.
    const mark = purpose === "SPECIAL" ? { is_special_default: version.is_special_default } : {};
    const standard = { ...toSamplingPlanStandard(version), ...mark };
    const waiting = await readWaitingIssues(prisma, incoming.items.flatMap((item) => item.lots.map((lot) => lot.id)));
    return {
        standard: { slug: version.slug, version_number: standard.version_number, name: version.name, is_default: version.is_default, ...mark },
        lots: incoming.items.flatMap((item) => {
            const line = item.po_item;
            if (line === null) throw new Error("QC_ITEM_LINE_EXPECTED: incoming item without its PO line");
            return item.lots.flatMap((lot) => {
                const active = activeDecisions(lot.decisions);
                // A held lot can start a new check (final-decision BR34). BR44: a later decision keeps the plan of the first one, so its lot has no version choice.
                const restarted = decisionsBeforeRecheck(active);
                const before = restarted ?? active;
                if (before.some((decision) => decision.defect_qty !== null)) return [];
                const waitingQty = restarted ? 0 : waiting.get(lot.id) ?? 0;
                return [{ lot_slug: lot.slug, sampling_plan: computeSamplingPlan(planInput(line, lot, before, waitingQty), standard, purpose) }];
            });
        }),
    };
};

// ─── Photo of a baris cacat (lot-inspection api.md, AB12) ────────────────────
/** A short-lived link of one photo. 404 for a photo of another Incoming, 403 without the PO category read key. */
export const defectPhotoLink = async (slug: string, photoSlug: string, actor: QCActor): Promise<ResponseQCDefectPhotoLinkDTO> => {
    const incoming = await prisma.qCIncoming.findUnique({ where: { slug }, select: { id: true, po: { select: { supplier: { select: { source: true, is_fragrance: true } } } } } });
    if (!incoming) throw qcNotFound("Incoming QC tidak ditemukan");
    assertQcCategory(actor, incoming.po.supplier, "read");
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
    assertQcCategory(actor, incoming.po.supplier, "read");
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

/**
 * Every field of the item and each photo: the same key with other content is a conflict (S11). JSON leaves out an absent field, so
 * `special_tests` joins the hash only when the item has it, and an older retry keeps its hash (special-test api.md → Request hash).
 */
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
    assertQcCategory(actor, po.supplier, "read");
}

/**
 * Saves the quality check of one lot with its baris reject, its special tests, and the photos of every test. The server computes the
 * plans, the recommendations, and the source of each line from the locked rows (S10). The photos are stored before the transaction,
 * only within the photo limits (special-test N4). A refusal, a replay, or a failed write deletes them again (lot-inspection flow.md →
 * Save a decision).
 */
export const recordDecisions = async (slug: string, data: DecideIncomingInput, actor: QCActor): Promise<IncomingResult> => {
    const item = data.decision_items[0]!;
    checkDecisionPhotos(item, data.photos ?? []);
    // BR12, AB1; special-test BR7, AB3: an item or a special test that names its version needs the choose key. The key check runs
    // before any read or write.
    if (item.sampling_standard_slug !== undefined || item.special_tests?.some((test) => test.sampling_standard_slug !== undefined)) {
        assertPermission(actor, PERMISSIONS.qc.incomingSamplingChoose);
    }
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
    // special-test N4, AB5: above a limit nothing is stored; the refusal comes under the locks after the second replay lookup.
    const stored = exceedsPhotoLimits(item) ? [] : await storeDecisionPhotos(identity.id, photos);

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
    const { lot } = locked;
    // The step of the lot and its keys go before the field rules, so a field error never hides a 400 or a 403 (full-inspection api.md →
    // Cases while a HOLD is open).
    // special-test N10: the locked history gives each line its test and each test its destructive flag to the rules.
    const loaded = await loadDecisionHistory(tx, lot.id);
    // BR34: a check of a held lot that names its plan takes a new sample, so it replaces the HOLD. Without a plan it follows the HOLD.
    const restarted = item.sampling_plan_key !== undefined && item.result !== "REJECT_LOT" ? historyBeforeRecheck(loaded) : undefined;
    const waits = await waitsForSort(tx, loaded);
    assertCheckAllowed(lot, loaded, item.result, { starts: restarted !== undefined, waits });
    // final-decision BR43: the rejection of the whole lot is a final decision, so it needs the batch before any posting.
    if (item.result === "REJECT_LOT") assertLotBatch(lot);
    // BR36: without a new sample the Release overrules the HOLD, so it needs the release key. A new check only ends the check, and the
    // result of an open order answers the HOLD (full-inspection BR7). A result without an order keeps the key check first (AB6).
    const answersOrder = waits && item.checked_qty !== undefined;
    if (item.result === "RELEASED" && !restarted && !answersOrder && loaded.decisions.at(-1)?.result === "HOLD") assertPermission(actor, PERMISSIONS.qc.incomingRelease);
    if (item.checked_qty !== undefined) assertSortResultAllowed(lot, loaded, waits);

    // After the replay read under the locks: a resend of an older request replays instead (final-decision BR50, BR53, AB26).
    assertDecisionPhotoRules(item);
    const defects = item.defects ?? [];
    const specialTests = item.special_tests ?? [];
    const visual: QualityCheckEntry = {
        result: item.result, total_reject_qty: item.total_reject_qty ?? 0, defects, deviation_reason: item.deviation_reason, full_inspection: item.full_inspection,
        checked_qty: item.checked_qty,
    };
    // BR9, BR15: a quantity in the item unit is whole for an FG item. One read of the PO line, one check per quantity.
    await assertItemUnitQuantities(tx, lot, [
        ...[visual.total_reject_qty, ...defects.map((defect) => defect.defect_qty)].map((quantity) => ({ quantity, path: ["decision_items", 0, "total_reject_qty"] })),
        ...(item.checked_qty === undefined ? [] : [{ quantity: item.checked_qty, path: ["decision_items", 0, "checked_qty"] }]),
    ]);
    const history = restarted ?? loaded;
    assertSpecialTestsAllowed(item, history);
    const { active, special, row: plan, specialTests: planned } = await planDecision(tx, lot, history, item);
    const decisionLot = toDecisionLot(lot, history, plan);
    // special-test BR9, BR24: the recommendation, the deviation reason, and the n unit bound read every test.
    const checks: SpecialTestCheck[] = planned.map((test, index) => ({
        total_issue_qty: specialTests[index]!.total_issue_qty, plan: test.plan, destructive: specialTests[index]!.destructive,
    }));
    const entry: QualityCheckEntry = { ...visual, special_tests: checks };
    // special-test BR12 before BR21 (api.md → Sample and destructive rules), so a full inspection names its own reason.
    assertDestructiveAllowed(lot, specialTests, planned);
    // BR21 bounds only a check that takes a new sample. A follow-up that reuses the first sample and the rejection of the whole lot take
    // none, so a HOLD that a Goods Issue debited below the stored n unit still ends (review be r1 B1).
    if (item.result !== "REJECT_LOT" && history.sample === undefined) assertSpecialSamplesFit(decisionLot, checks);
    // special-test BR11: the server takes the destroyed units from the stored plan of each destructive test (S10, AB1).
    const destroyed = specialTests.flatMap((test, index) => (test.destructive ? [{ index, name: test.name, qty: planned[index]!.plan.sample_size }] : []));
    const destroyedQty = destroyed.reduce((total, test) => total.plus(test.qty), ZERO);
    // A HOLD keeps the undecided quantity without the units that this check destroys.
    const heldQty = lot.hold_qty.minus(destroyedQty);
    if (item.full_inspection) assertFullSortOffered(history.sample === undefined ? plan?.sample_size ?? null : null, heldQty, history, ["decision_items", 0, "full_inspection"]);
    assertCheckRules(entry, decisionLot, restarted && { recheck_reason: item.recheck_reason });

    const occurredOn = serverBusinessDate();
    const decision = await storeDecision(tx, { ...locked, occurredOn, actor, idempotency }, {
        // BR13: the rejection of the lot is its final decision. No GOOD is left for a sample or for a warehouse.
        result: item.result === "REJECT_LOT" ? "DECIDED" : item.result,
        quantity: { good: ZERO, reject: item.result === "REJECT_LOT" ? lot.hold_qty : ZERO },
        // A HOLD moves no stock. It keeps the undecided quantity that its Berita Acara names (lot-inspection BR51), after the destroyed
        // units of this check left (special-test BR18, flow.md → Values before the insert: the qc_decisions CHECK needs it at insert).
        hold: item.result === "HOLD" ? { held_qty: heldQty, ba_number: await nextBaNumber(tx, "BAH", occurredOn.value) } : undefined,
        sample: history.sample
            ? { sample_decision_id: history.sample.id }
            : { defect_qty: entry.total_reject_qty, recommendation: entryRecommendation(decisionLot, entry.total_reject_qty, checks) },
        // A reason that no rule asks for is not stored, so "against the recommendation" is never shown by mistake. A Cek ulang always
        // has one (full-inspection BR15).
        deviation_reason: item.result === "RECHECK" || needsDeviationReason(entry, decisionLot) ? item.deviation_reason : null,
        recheck_reason: restarted ? item.recheck_reason : null,
        full_inspection: item.full_inspection,
        checked_qty: item.checked_qty,
        notes: item.notes,
        plan,
    });
    const testIds = await createSpecialTests(tx, decision.id, specialTests, planned);
    // special-test BR11, plan N3: under the lot lock, in this transaction; the deferred match trigger checks each test at the commit.
    await postSpecialTestIssues(tx, decision.lot, destroyed.map(({ index, name, qty }) => ({ special_test_id: testIds[index]!, name, qty })), {
        decision_id: decision.id, occurredOn, actor,
    });
    // BR44, BR47: the lines of the first check are the cacat sampel, and the ones after it are the cacat sortir. special-test N2: one
    // position sequence, the visual lines first, then the lines of tests 1 to 3.
    await createDefects(tx, { id: decision.id, lot_id: lot.id }, history.sample ? "SORTING" : "SAMPLE", defects, stored,
        specialTests.map((test, index) => ({ id: testIds[index]!, defects: test.defects })));
    await refreshIncomingStatuses(tx, [locked.incoming.id]);
    // T12 note (a): the marked version of this read gives the answer its special plans without a second read.
    return storeResult(tx, idempotency, locked.incoming.id, { active, special });
}

type SpecialTestInput = NonNullable<DecisionItem["special_tests"]>[number];

/** special-test BR12: why "Uji merusak sampel" is refused, with the text that the form shows under the tick (ui.md → Elements). */
type DestructiveRefusal = QCSpecialTestBlockerDTO | "FULL_INSPECTION";
const DESTRUCTIVE_REFUSALS: Record<DestructiveRefusal, string> = {
    DESTINATION: "Uji merusak tidak bisa dipakai: stok lot sudah di gudang tujuan",
    NOT_COUNTED: "Selesaikan Cek Kuantitas dulu",
    FULL_INSPECTION: "Uji merusak tidak bisa dipakai pada pemeriksaan penuh",
};

const destructiveRefusal = (lot: Pick<LockedItemLot, "stock_place" | "counted_at">, test: PlannedSpecialTest): DestructiveRefusal | null => {
    if (lot.stock_place === "DESTINATION") return "DESTINATION";
    if (lot.counted_at === null) return "NOT_COUNTED";
    return (test.row.full_inspection_reason ?? null) === null ? null : "FULL_INSPECTION";
};

/**
 * special-test BR12, AC28, AC38, AC39: a destructive test needs a counted lot whose stock is in Gudang QC (a DIRECT lot included) and
 * a plan that is not a full inspection. The caller holds the lot lock. 422 QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED with one detail per
 * refused test, at its tick, with the reason.
 */
function assertDestructiveAllowed(lot: LockedItemLot, tests: readonly SpecialTestInput[], planned: readonly PlannedSpecialTest[]): void {
    const refused = tests.flatMap((test, index) => {
        const reason = test.destructive ? destructiveRefusal(lot, planned[index]!) : null;
        if (reason === null) return [];
        return [{ path: ["decision_items", 0, "special_tests", index, "destructive"], message: DESTRUCTIVE_REFUSALS[reason], reason }];
    });
    if (refused.length === 0) return;
    throw new ValidationError(refused[0]!.message, refused, 422, "QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED");
}

/**
 * Writes the special tests of a check in one batch (special-test BR2–BR5, BR20): the name, the destructive flag, the plan snapshot,
 * the Jumlah cacat, and its recommendation (BR9). Returns their ids in the order of the request, for their lines.
 */
async function createSpecialTests(tx: QCClient, decisionId: string, tests: readonly SpecialTestInput[], planned: readonly PlannedSpecialTest[]): Promise<string[]> {
    if (tests.length === 0) return [];
    const rows = tests.map((test, index) => {
        const { row, plan } = planned[index]!;
        return {
            id: crypto.randomUUID(), decision_id: decisionId, position: index + 1, name: test.name, destructive: test.destructive,
            // A test always has a plan, so it always has a recommendation.
            defect_qty: test.total_issue_qty, recommendation: recommendDecision(test.total_issue_qty, plan)!, ...row,
        };
    });
    await tx.qCDecisionSpecialTest.createMany({ data: rows });
    return rows.map((row) => row.id);
}
