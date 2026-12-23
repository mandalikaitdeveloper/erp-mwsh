import type { Prisma } from "@prisma/client";
import {
    activeDecisions,
    decisionsBeforeRecheck,
    findQualityCheckIssues,
    findRecheckIssues,
    findSampleDecision,
    offersFullSort,
    QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE,
    recheckIssues,
    samplesAboveUndecided,
    startDecisionQuantities,
    type DecisionIssue,
    type DecisionLot,
    type DecisionPlan,
    type DecisionSpecialTest,
    type LotCheck,
    type QualityCheckEntry,
    type SpecialTestCheck,
} from "@erp/shared/qc/incoming/decision-calculation";
import { openFullInspection, rechecksLeft } from "@erp/shared/qc/incoming/final-decision-calculation";
import { ValidationError } from "../../../../../lib/errors.js";
import { itemQtyOfLine } from "../../internal/direct-stock.shared.js";
import { recheckLimit, samplingPlanChanged, stateInvalid, toQty, type LockedItemLot, type QCClient } from "../../internal/qc.shared.js";
import { readLotLines } from "../../internal/lot-unit.shared.js";
import { toLotCheck } from "../../internal/recheck-issue.shared.js";
import { computeSamplingPlan, type SamplingPlanLot } from "../../internal/sampling-plan.calc.utils.js";
import { samplingStandardInclude, toSamplingPlanStandard } from "../../internal/sampling-standard.shared.js";
import { planInput, type ActiveStandard } from "./incoming-decision-view.shared.js";

// The rules of a quality decision that need the locked lot (lot-inspection data.md -> Calculation rules). The formulas are in
// @erp/shared decision-calculation; this file reads their input and turns their result into an answer.

// special-test N10: a line names its test by `special_test_id`; the tests of the lines come in one read (loadDecisionHistory).
// The lines keep their stored order, so the history shows the visual lines before the special ones (review be r1 B6, T06).
const decisionInclude = {
    defects: { select: { source: true, defect_qty: true, special_test_id: true }, orderBy: { position: "asc" } },
    sampling_plan: true,
} satisfies Prisma.QCDecisionInclude;
type DecisionRow = Prisma.QCDecisionGetPayload<{ include: typeof decisionInclude }>;

/**
 * The active decisions of a lot from the oldest to the newest, and the one with its cacat sampel (BR44). `decisions` leaves out each
 * check that a later one replaced; `rows` and `checks` hold them too (final-decision BR12, BR34). `issues`: what the "Cek ulang" of the
 * lot keep in REJECT, and the part that waits for a final decision (full-inspection BR19).
 */
export type DecisionHistory = {
    rows: DecisionRow[]; checks: StoredCheck[]; decisions: StoredCheck[]; issues: ReturnType<typeof recheckIssues>; sample: DecisionRow | undefined;
};
type StoredCheck = LotCheck & { row: DecisionRow };

type LineTest = DecisionSpecialTest & { decision_id: string };

/**
 * The special tests that the lines of the decisions name (special-test N10, BR13): their position and destructive flag. One
 * statement, and none when no line belongs to a special test (D09): a nested relation read would send it for every history read.
 * A test without a line changes no rule, so it needs no row here.
 */
async function readLineTests(tx: QCClient, rows: readonly DecisionRow[]): Promise<Map<string, LineTest>> {
    const ids = [...new Set(rows.flatMap((row) => row.defects.flatMap((defect) => (defect.special_test_id === null ? [] : [defect.special_test_id]))))];
    if (ids.length === 0) return new Map();
    const tests = await tx.qCDecisionSpecialTest.findMany({ where: { id: { in: ids } }, select: { id: true, decision_id: true, position: true, destructive: true } });
    return new Map(tests.map(({ id, ...test }) => [id, test]));
}

export async function loadDecisionHistory(tx: QCClient, lotId: string): Promise<DecisionHistory> {
    const rows = await tx.qCDecision.findMany({
        where: { lot_id: lotId, corrections: { none: {} } },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: decisionInclude,
    });
    const tests = await readLineTests(tx, rows);
    const checks = rows.map((row) => ({
        row,
        ...toLotCheck({
            ...row,
            corrections: [],
            defects: row.defects.map(({ special_test_id, ...defect }) => ({ ...defect, special_test: special_test_id === null ? null : { position: tests.get(special_test_id)!.position } })),
            special_tests: [...tests.values()].filter((test) => test.decision_id === row.id).sort((left, right) => left.position - right.position),
        }),
    }));
    const decisions = activeDecisions(checks);
    return { rows, checks, decisions, issues: recheckIssues(checks), sample: findSampleDecision(decisions)?.row };
}

/**
 * The history that a new check of a held lot starts from, or undefined when the lot has no HOLD that it can replace (final-decision BR34).
 * That check replaces every "Cek ulang" before the HOLD too, so no issue counts (full-inspection BR19).
 */
export function historyBeforeRecheck({ rows, checks, decisions }: DecisionHistory): DecisionHistory | undefined {
    const before = decisionsBeforeRecheck(decisions);
    return before ? { rows, checks, decisions: before, issues: { carried_issue_qty: 0, waiting_issue_qty: 0 }, sample: findSampleDecision(before)?.row } : undefined;
}

/**
 * full-inspection BR5, BR10: the lot waits for the result of "Sortir 100%". One statement, and none when the newest check is not a HOLD
 * (D09). The caller holds the lock of the lot.
 */
export async function waitsForSort(tx: QCClient, { rows }: DecisionHistory): Promise<boolean> {
    const newest = rows.at(-1);
    if (newest?.result !== "HOLD") return false;
    const order = await tx.qCFullInspection.findUnique({ where: { decision_id: newest.id }, select: { id: true } });
    return openFullInspection([{ result: newest.result, reversed: false, full_inspection: order }]) !== null;
}

/**
 * The step of the lot accepts this check (final-decision BR12, BR13, BR34, AB3). `starts`: the check takes a new sample, which a lot
 * that `waits` for its sort result refuses (full-inspection BR10). An open HOLD also takes a Release or the rejection of the lot
 * without one. The caller holds the lock of the lot.
 */
export function assertCheckAllowed(lot: LockedItemLot, history: DecisionHistory, result: QualityCheckEntry["result"], { starts, waits }: { starts: boolean; waits: boolean }): void {
    if (lot.hold_qty.lte(0)) throw stateInvalid(`Lot ${lot.lot_code} tidak punya jumlah yang belum diputuskan`);
    // BR28: the rejection of a lot moves its stock, so the quantity must be known first.
    if (result === "REJECT_LOT" && lot.counted_at === null) throw stateInvalid(`Selesaikan cek kuantitas lot ${lot.lot_code} dulu, lalu tolak seluruh lot`);
    const newest = history.decisions.at(-1)?.row;
    if (newest?.result === "RELEASED") throw stateInvalid(`Lot ${lot.lot_code} sudah di-release dan menunggu keputusan akhir`);
    if (newest?.result === "HOLD") {
        if (starts && waits) throw stateInvalid(`Lot ${lot.lot_code} menunggu hasil Sortir 100%. Isi hasil sortir dulu`);
        if (!starts && (result === "HOLD" || result === "RECHECK")) throw stateInvalid(`Lot ${lot.lot_code} sudah HOLD. Mulai cek baru dari Tindak Lanjut Hold`);
    } else if (result === "REJECT_LOT") throw stateInvalid(`Seluruh lot ${lot.lot_code} hanya bisa ditolak sesudah HOLD`);
    if (result === "RECHECK" && rechecksLeft(history.rows.map((row) => ({ result: row.result, reversed: false }))) === 0) throw recheckLimit(lot.lot_code);
}

/**
 * full-inspection BR5, BR6, A1, A6: a result needs an open order, a finished count, and units that the sample did not cover. The value
 * of `checked_qty` is a rule of the check (`assertCheckRules`). The caller holds the lock of the lot.
 */
export function assertSortResultAllowed(lot: LockedItemLot, history: DecisionHistory, waits: boolean): void {
    if (!waits) throw stateInvalid(`Lot ${lot.lot_code} tidak menunggu hasil Sortir 100%`);
    if (lot.counted_at === null) throw stateInvalid(`Selesaikan cek kuantitas lot ${lot.lot_code} dulu, lalu isi hasil sortir`);
    if (startDecisionQuantities(toDecisionLot(lot, history, null)).good_qty <= 0) {
        throw stateInvalid(`Tidak ada sisa lot ${lot.lot_code} untuk disortir. Kepala QC memutuskan tanpa hasil`);
    }
}

/**
 * final-decision BR43, I16: the final decision and the rejection of the whole lot need the supplier batch of the lot. The caller
 * holds the lock of the lot and has checked the replay, so the answer is a sure refusal. Only "Ubah Terima Fisik" sets the batch.
 */
export function assertLotBatch(lot: Pick<LockedItemLot, "lot_code" | "supplier_batch">): void {
    if (lot.supplier_batch !== null) return;
    throw new ValidationError(
        `Batch supplier belum diisi: isi batch supplier ${lot.lot_code} lewat Ubah Terima Fisik sebelum keputusan akhir.`, undefined, 422, "QC_SUPPLIER_BATCH_REQUIRED",
    );
}

/** What the calculation rules read from the locked lot. The posted special-test Goods Issues are out of the whole (special-test BR22). */
export const toDecisionLot = (lot: LockedItemLot, history: DecisionHistory, plan: DecisionPlanRow | null): DecisionLot =>
    ({ lot_qty: toQty(lot.accepted_qty), undecided_qty: toQty(lot.hold_qty), special_sample_qty: toQty(lot.special_sample_qty), ...history.issues, decisions: history.decisions, plan });

/** The plan of a decision: what the rules read, and the row that it stores. Null for a lot without a plan (BR42). */
export type DecisionPlanRow = Omit<Prisma.QCDecisionSamplingPlanCreateManyInput, "decision_id">;
/** The plan of one special test (special-test BR5, BR7): the snapshot that its row stores, and what the rules read. */
export type PlannedSpecialTest = { row: DecisionPlanRow; plan: DecisionPlan };
/**
 * `special` is the version with the mark "Default Uji Khusus" of the same read, or null without a mark (special-test BR6); the
 * answer build shows the special plans from it (T12 note (a)). `specialTests` follow the order of the request.
 */
export type PlannedDecision = { active: ActiveStandard; special: ActiveStandard; row: DecisionPlanRow | null; specialTests: PlannedSpecialTest[] };
export type PlanChoice = { sampling_plan_key?: string | undefined; sampling_standard_slug?: string | undefined; sampling_reason?: string | undefined };
/** What a special test of the request names for its plan (special-test api.md → Special test item). */
export type SpecialTestChoice = { sampling_plan_key: string; sampling_standard_slug?: string | undefined; sampling_reason?: string | undefined };

type VersionRow = Prisma.QCSamplingStandardGetPayload<{ include: typeof samplingStandardInclude }>;

/** A version with its matrix and both marks, so the visual plan reads `is_default` and a special plan `is_special_default` (N5). */
const withStandard = (row: VersionRow | undefined): ActiveStandard =>
    (row ? { id: row.id, standard: { ...toSamplingPlanStandard(row), is_special_default: row.is_special_default } } : null);

/** The stored plan columns of an APPLICABLE plan of `version`. */
const planRow = (version: NonNullable<ActiveStandard>, plan: Extract<ReturnType<typeof computeSamplingPlan>, { state: "APPLICABLE" }>, mark: { was_default: boolean; chosen_reason: string | null }): DecisionPlanRow => ({
    standard_id: version.id,
    ...mark,
    level: plan.level,
    lot_min: plan.lot_min,
    lot_max: plan.lot_max,
    lot_qty: plan.lot_qty,
    cell_sample_size: plan.cell_sample_size,
    cell_ac: plan.cell_ac,
    sample_size: plan.sample_size,
    ac: plan.ac,
    full_inspection_reason: plan.full_inspection,
});

const SPECIAL_TESTS_PATH = ["decision_items", 0, "special_tests"] as const;

/** special-test BR8, BR16: only a check that takes a new sample of a lot with a plan has special tests. */
const specialTestNotAllowed = (): ValidationError => {
    const message = "Uji khusus hanya untuk cek yang mengambil sampel baru pada lot dengan rencana sampling";
    return new ValidationError(message, [{ path: [...SPECIAL_TESTS_PATH], message }], 422, "QC_SPECIAL_TEST_NOT_ALLOWED");
};

/**
 * special-test-required BR6, BR8, api.md → Refusal: an item with the flag "Wajib uji khusus" needs at least one special test in a
 * check that takes a new sample under a live plan. The message tells the user without a Default Uji Khusus to ask the Kepala QC.
 */
const specialTestRequired = (hasDefault: boolean): ValidationError => {
    const message = hasDefault
        ? "Item ini wajib uji khusus. Tambahkan minimal satu uji khusus."
        : "Item ini wajib uji khusus. Minta Kepala QC menetapkan Default Uji Khusus.";
    return new ValidationError(message, [{ path: [...SPECIAL_TESTS_PATH], message }], 422, "QC_SPECIAL_TEST_REQUIRED");
};

/**
 * special-test BR8, BR16, AC18: the rejection of the whole lot, and a follow-up of a HOLD that reuses the first sample, take no
 * special test. The caller holds the lot lock; a lot without a plan is refused by `planDecision`.
 */
export function assertSpecialTestsAllowed(item: { result: QualityCheckEntry["result"]; special_tests?: readonly unknown[] | undefined }, history: DecisionHistory): void {
    if (item.special_tests !== undefined && (item.result === "REJECT_LOT" || history.sample !== undefined)) throw specialTestNotAllowed();
}

/**
 * The plans of the special tests (special-test BR5, BR7; api.md → Plan key): the Default Uji Khusus, or a chosen PUBLISHED version,
 * on the lot quantity of the visual plan. Throws 422 QC_SPECIAL_DEFAULT_MISSING for a test without a version while no version holds
 * the mark, and 409 SAMPLING_PLAN_CHANGED for a chosen version that is no longer PUBLISHED or a key that is not the current one.
 */
function planSpecialTests(tests: readonly SpecialTestChoice[], versions: readonly VersionRow[], special: ActiveStandard, live: SamplingPlanLot): PlannedSpecialTest[] {
    return tests.map((test, index) => {
        const chosenSlug = test.sampling_standard_slug;
        const version = chosenSlug === undefined ? special : withStandard(versions.find((row) => row.slug === chosenSlug));
        if (!version && chosenSlug === undefined) {
            const message = "Belum ada standar default uji khusus. Pilih standar sampling untuk uji ini";
            throw new ValidationError(message, [{ path: [...SPECIAL_TESTS_PATH, index], message }], 422, "QC_SPECIAL_DEFAULT_MISSING");
        }
        if (!version) throw samplingPlanChanged();
        const plan = computeSamplingPlan(live, version.standard, "SPECIAL");
        if (plan.state !== "APPLICABLE" || plan.plan_key !== test.sampling_plan_key) throw samplingPlanChanged();
        // BR7: the reason stays only for a chosen version other than the Default Uji Khusus (data.md → chosen_reason).
        const isDefault = version.id === special?.id;
        return {
            row: planRow(version, plan, { was_default: isDefault, chosen_reason: chosenSlug === undefined || isDefault ? null : test.sampling_reason ?? null }),
            plan: { sample_size: plan.sample_size, ac: plan.ac },
        };
    });
}

/**
 * The plan of a decision of a locked lot (sampling-standard-simplify BR12, flow.md -> Locks), and the plans of its special tests
 * (special-test BR5, BR7, BR8). The table lock in SHARE mode waits for a standard write in progress and keeps the next one out until
 * the commit. The reads run after it, so a move of either mark, an archive, or a unit change that committed while the request waited
 * counts. One read gives the default version, the version with the mark "Default Uji Khusus", and every chosen version (D09). A later
 * decision keeps the plan of the first one.
 */
export async function planDecision(
    tx: QCClient, lot: LockedItemLot, history: DecisionHistory,
    // `result` is set by a check save only: the rule "Wajib uji khusus" applies to a check, not to the final decision.
    choice: PlanChoice & { special_tests?: readonly SpecialTestChoice[] | undefined; result?: QualityCheckEntry["result"] | undefined },
): Promise<PlannedDecision> {
    await tx.$executeRaw`LOCK TABLE qc_sampling_standards IN SHARE MODE`;
    const chosenSlug = choice.sampling_standard_slug;
    const tests = choice.special_tests ?? [];
    const chosenSlugs = [...new Set([chosenSlug, ...tests.map((test) => test.sampling_standard_slug)].filter((slug) => slug !== undefined))];
    const versions = await tx.qCSamplingStandard.findMany({
        where: { OR: [{ is_default: true }, { is_special_default: true }, ...(chosenSlugs.length > 0 ? [{ slug: { in: chosenSlugs }, status: "PUBLISHED" as const }] : [])] },
        include: samplingStandardInclude,
    });
    const active = withStandard(versions.find((row) => row.is_default));
    const special = withStandard(versions.find((row) => row.is_special_default));

    if (history.sample) {
        // BR44: the cacat sampel and the plan come from the first decision, so a request that names a plan read an older lot.
        if (choice.sampling_plan_key !== undefined || chosenSlug !== undefined) throw samplingPlanChanged();
        const { decision_id: _first, ...row } = history.sample.sampling_plan ?? { decision_id: null };
        return { active, special, row: history.sample.sampling_plan ? (row as DecisionPlanRow) : null, specialTests: [] };
    }

    const version = chosenSlug === undefined ? active : withStandard(versions.find((row) => row.slug === chosenSlug));
    // BR14, AC18, AC20: the chosen version is the draft, an archived version, or no version.
    if (chosenSlug !== undefined && !version) throw samplingPlanChanged();
    // BR16: the unit and the quantity of the plan come from the PO line (line unit, item unit, frozen factor) of the locked lot.
    const line = (await readLotLines(tx, [lot.id])).get(lot.id);
    if (!line) throw new Error(`QC_ITEM_LINE_EXPECTED: lot ${lot.id} has no PO line`);
    const live: SamplingPlanLot = planInput(line, lot, history.decisions.map(({ row }) => row), history.issues.waiting_issue_qty);
    const plan = computeSamplingPlan(live, version?.standard ?? null);
    // BR12, AC29: a lot without a plan carries no version.
    if (chosenSlug !== undefined && plan.state !== "APPLICABLE") throw samplingPlanChanged();
    if (choice.sampling_plan_key !== undefined && choice.sampling_plan_key !== plan.plan_key) throw samplingPlanChanged();
    if (plan.state !== "APPLICABLE" || !version) {
        // special-test BR8, AC18: only a lot with a Rencana Sampling has special tests.
        if (choice.special_tests !== undefined) throw specialTestNotAllowed();
        return { active, special, row: null, specialTests: [] };
    }
    // S10, AB5: the stored plan is the server plan, never a value of the request. BR13: the reason stays only for a named
    // version other than the default (data.md -> chosen_reason). The request hash still holds it (L464).
    // special-test-required BR6, BR9: the flag is read here, under the lot lock and at save time, so a change after the detail read applies.
    // BR7: a REJECT_LOT, a follow-up that reuses the sample (returned above), and a lot without a plan (returned above) are free.
    if (choice.result !== undefined && choice.result !== "REJECT_LOT" && tests.length === 0) {
        const flagged = await tx.item.findUnique({ where: { id: lot.item_id }, select: { special_test_required: true } });
        if (flagged?.special_test_required) throw specialTestRequired(special !== null);
    }
    const isDefault = version.id === active?.id;
    const row = planRow(version, plan, { was_default: isDefault, chosen_reason: chosenSlug === undefined || isDefault ? null : choice.sampling_reason ?? null });
    return { active, special, row, specialTests: planSpecialTests(tests, versions, special, live) };
}

/**
 * BR9, BR15 (design → Revision R2, replaces `assertFgWholeQuantities`): each quantity, in the PO line unit, must be a valid item-unit
 * quantity of the lot: whole for an FG item, at most 2 decimals for an RM item, else 422 QC_ITEM_UNIT_QTY_INVALID at its path.
 * Nothing is rounded. One statement reads the line; the check runs before any posting.
 */
export async function assertItemUnitQuantities(
    tx: QCClient, lot: Pick<LockedItemLot, "id">, checks: ReadonlyArray<{ quantity: Prisma.Decimal.Value; path: Array<string | number> }>,
): Promise<void> {
    if (checks.length === 0) return;
    const line = (await readLotLines(tx, [lot.id])).get(lot.id);
    if (!line) throw new Error(`QC_ITEM_LINE_EXPECTED: lot ${lot.id} has no PO line`);
    for (const { quantity, path } of checks) itemQtyOfLine(line, quantity, path);
}

/**
 * special-test BR21, AC29: the n unit of the visual test and of every special test fit the undecided quantity. The caller holds the
 * lot lock; the check runs at creation only (data.md → Data rules), and only for a check that takes a new sample.
 */
export function assertSpecialSamplesFit(lot: DecisionLot, specialTests: readonly SpecialTestCheck[]): void {
    if (!samplesAboveUndecided(lot, specialTests)) return;
    throw new ValidationError(QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE, [{ path: [...SPECIAL_TESTS_PATH], message: QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE }], 422, "QC_SPECIAL_SAMPLE_ABOVE_LOT");
}

/** special-test BR4, AC9: the Total Issue of a special test is at most the n unit of its plan. Paths are relative to the item. */
const specialTestIssues = (tests: readonly SpecialTestCheck[]): DecisionIssue[] => tests.flatMap((test, index) => (test.total_issue_qty > test.plan.sample_size
    ? [{ path: ["special_tests", index, "total_issue_qty"], message: `Total issue melebihi ${test.plan.sample_size} unit yang diperiksa` }]
    : []));

/**
 * full-inspection BR4: "Sortir 100%" needs an own sample of a plan that is smaller than the quantity that this HOLD keeps, without the
 * waiting issues of a "Cek ulang" (AC48). `sampleSize` is null for a check without one. 422 QC_FULL_INSPECTION_NOT_OFFERED at `path`, the
 * field of the choice or of the move.
 */
export function assertFullSortOffered(sampleSize: number | null, heldQty: Prisma.Decimal, { issues }: DecisionHistory, path: Array<string | number>): void {
    if (offersFullSort(sampleSize, toQty(heldQty.minus(issues.waiting_issue_qty)))) return;
    const message = "Sortir 100% tidak tersedia: semua unit sudah diperiksa, atau lot tidak punya rencana sampling";
    throw new ValidationError(message, [{ path, message }], 422, "QC_FULL_INSPECTION_NOT_OFFERED");
}

/**
 * Refuses a check that breaks a rule of the lot (final-decision BR9-BR12; special-test BR4, BR9; full-inspection BR15, BR16).
 * `newSample` is set when the check replaces an open HOLD. The rules run after the second replay lookup, never in the parse, so a
 * request from before them still replays (plan N5). The paths name the fields of the decision item.
 */
export function assertCheckRules(entry: QualityCheckEntry, lot: DecisionLot, newSample?: { recheck_reason: string | undefined }): void {
    const issues = [
        ...findQualityCheckIssues(entry, lot),
        ...findRecheckIssues(entry, lot),
        ...(newSample && !newSample.recheck_reason?.trim() ? [{ path: ["recheck_reason"], message: "Alasan wajib diisi" }] : []),
        ...specialTestIssues(entry.special_tests ?? []),
    ];
    if (issues.length > 0) {
        throw new ValidationError("Data cek kualitas tidak valid", issues.map(({ path, message }) => ({ path: ["decision_items", 0, ...path], message })), 422);
    }
}
