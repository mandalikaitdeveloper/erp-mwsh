import type { Prisma } from "@prisma/client";
import { activeDecisions, decisionsBeforeRecheck } from "@erp/shared/qc/incoming/decision-calculation";
import { decisionDefectSelect, toDecisionDefects } from "../../internal/decision-defect.shared.js";
import { lotPlanInput } from "../../internal/lot-unit.shared.js";
import { dateOnly, sumDecimal, toQcAttachment, toQty, type QCClient, type QcItemLine } from "../../internal/qc.shared.js";
import { waitingIssueOf } from "../../internal/recheck-issue.shared.js";
import { computeSamplingPlan, type SamplingPlanLot, type SamplingPlanStandard } from "../../internal/sampling-plan.calc.utils.js";
import { readStoredSamplingPlans, samplingStandardInclude, toSamplingPlanStandard, type SamplingStandardRow } from "../../internal/sampling-standard.shared.js";
import type { CurrentHoldActions } from "./incoming-hold-action.shared.js";
import type {
    QCSamplingPlanDTO,
    QCSamplingPlanStoredDTO,
    QCSpecialTestBlockerDTO,
    ResponseQCDecisionSpecialTestDTO,
    ResponseQCIncomingDTO,
} from "../incoming.schema.js";

// The decision part of an Incoming lot: what the detail loads for it, its sampling plan, and how it answers both. The
// count part is in incoming-count-view.shared.ts. incoming-read.shared.ts joins the two parts.

/**
 * One stored special test with its plan snapshot (special-test BR20). The label of its version comes from one read for all tests
 * (readSpecialTestVersions), and its Goods Issue from the Goods Issues of its decision: a nested relation read would send its
 * statement also for a detail without any special test (D09).
 */
const specialTestSelect = {
    id: true, position: true, name: true, destructive: true, defect_qty: true, recommendation: true, standard_id: true,
    level: true, lot_min: true, lot_max: true, lot_qty: true, cell_sample_size: true, cell_ac: true, sample_size: true, ac: true,
    full_inspection_reason: true, was_default: true, chosen_reason: true,
} satisfies Prisma.QCDecisionSpecialTestSelect;

export const decisionLotInclude = {
    incoming: { select: { coverage_rule: true } },
    // special-test-required api.md: the flag of the lot item, in the same read (D09).
    item: { select: { special_test_required: true } },
    decisions: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            corrections: { select: { id: true } },
            sample_decision: { select: { slug: true } },
            defects: { orderBy: { position: "asc" }, select: decisionDefectSelect },
            attachments: { where: { deleted_at: null }, orderBy: [{ created_at: "asc" }, { id: "asc" }] },
            issues: {
                orderBy: { issue_number: "asc" },
                select: {
                    slug: true, issue_number: true, purpose: true, recipient_name: true, purpose_detail: true, status: true, special_test_id: true,
                    items: { select: { issued_qty: true } },
                },
            },
            special_tests: { orderBy: { position: "asc" }, select: specialTestSelect },
            // The order of "Sortir 100%" (full-inspection BR5, BR13): one statement for all decisions (D09).
            full_inspection: { select: { at_check: true, reason: true, created_by: true, created_at: true } },
        },
    },
} satisfies Prisma.QCLotInclude;

type DecisionLotRow = Prisma.QCLotGetPayload<{ include: typeof decisionLotInclude }>;
type DecisionPart = Pick<
    NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number],
    | "decisions" | "sampling_plan" | "quality_status" | "stock_place" | "available_qty" | "handed_over_qty" | "total_box_count"
    | "special_plan" | "special_test_blockers" | "special_sample_qty" | "special_test_required"
>;
type DecisionRow = DecisionLotRow["decisions"][number];
type SpecialTestRow = DecisionRow["special_tests"][number];
type IssueRow = DecisionRow["issues"][number];

// ─── Sampling plan ───────────────────────────────────────────────────────────
type SampleSource = { defect_qty: Prisma.Decimal | null; sample_decision_id: string | null };

/**
 * The quantity that the cacat sampel of a first decision represent. After a decision from before the release it is the
 * undecided quantity (A15), otherwise the counted quantity. `active` holds the decisions without a correction, and none of them
 * has an own Jumlah cacat.
 */
const sampledQuantity = (lot: { accepted_qty: Prisma.Decimal; hold_qty: Prisma.Decimal }, active: readonly SampleSource[]): Prisma.Decimal =>
    active.some((decision) => decision.defect_qty === null && decision.sample_decision_id === null) ? lot.hold_qty : lot.accepted_qty;

/**
 * The lot quantity of a live plan: the received quantity before the count (BR8), and the sampled quantity after it. The detail, the
 * plans of a chosen version, and the save all ask this function, so their keys match. The waiting issues of a "Cek ulang" are set apart
 * from the undecided quantity, which the destroyed units already left (full-inspection A9). "Cek lagi" passes 0.
 */
export const planQuantity = (
    lot: { counted_at: Date | null; received_qty: Prisma.Decimal; accepted_qty: Prisma.Decimal; hold_qty: Prisma.Decimal }, active: readonly SampleSource[], waitingQty: number,
) => {
    const counted = waitingQty > 0 ? lot.hold_qty : sampledQuantity(lot, active);
    return { quantity: (lot.counted_at === null ? lot.received_qty : counted).minus(waitingQty).toFixed(2), is_counted: lot.counted_at !== null };
};

/**
 * The input of `computeSamplingPlan` for one lot (BR16): `planQuantity` is in the PO line unit, and `lotPlanInput` turns it into the unit
 * that the plan reads, the item unit when only that one is `PCS`. The detail, the plans of a chosen version, and the save all ask this
 * function, so their keys match.
 */
export const planInput = (line: QcItemLine, lot: Parameters<typeof planQuantity>[0], active: readonly SampleSource[], waitingQty: number) => {
    const { quantity, is_counted } = planQuantity(lot, active, waitingQty);
    return { ...lotPlanInput(line, quantity), is_counted };
};

/**
 * What the decision part of one detail reads next to its lots: the default version and the version with the mark "Default Uji
 * Khusus", read once, the stored plans of its decisions, and the boxes of the last count per lot (lot-release BR11). `special`
 * is null when no version holds the mark, and undefined when the caller did not read it (special-test BR6, BR7).
 */
export type SamplingPlanSource = {
    standard: SamplingPlanStandard | null;
    special?: SamplingPlanStandard | null | undefined;
    stored: ReadonlyMap<string, QCSamplingPlanStoredDTO>;
    boxes: ReadonlyMap<string, number>;
    /** The label of each version that a stored special test names, by its id. */
    versions: ReadonlyMap<string, SpecialTestVersion>;
};

/** What a lot plan comes from: a stored plan, the input of a live plan, or nothing (api.md → state table). */
type LotPlanBasis = { stored?: QCSamplingPlanStoredDTO | undefined; live?: SamplingPlanLot };

/**
 * The plan basis of one lot (api.md → state table). A lot without HOLD quantity shows the stored plan of its latest decision
 * that is not corrected, or none (row 1). An undecided rest after a first decision shows the stored plan of that decision
 * without a key, because the next decision copies it (lot-inspection BR44). Another undecided lot, and a held lot that can start a new
 * check (final-decision BR34), gets the live plan with its key (rows 2 to 6): from the sampled quantity after the count, else from `received_qty`, marked provisional (BR8).
 */
function lotPlanBasis(lot: DecisionLotRow, line: QcItemLine, source: SamplingPlanSource): LotPlanBasis {
    const decided = activeDecisions(lot.decisions.filter((decision) => decision.corrections.length === 0));
    // A held lot shows the plan of "Cek lagi", which replaces the HOLD and every "Cek ulang" before it (full-inspection BR19).
    const restarted = lot.hold_qty.gt(0) ? decisionsBeforeRecheck(decided) : null;
    const active = restarted ?? decided;
    const shown = lot.hold_qty.gt(0) ? active.find((decision) => decision.defect_qty !== null) : active.at(-1);
    if (shown) return { stored: source.stored.get(shown.id) };
    if (!lot.hold_qty.gt(0)) return {};
    return { live: planInput(line, lot, active, restarted ? 0 : waitingIssueOf(lot.decisions)) };
}

/** special-test BR12: why "Uji merusak sampel" is refused now. A full-inspection plan is a third reason that the card reads from its plan. */
const specialTestBlockers = (lot: Pick<DecisionLotRow, "counted_at" | "stock_place">): QCSpecialTestBlockerDTO[] => [
    ...(lot.counted_at === null ? (["NOT_COUNTED"] as const) : []),
    ...(lot.stock_place === "DESTINATION" ? (["DESTINATION"] as const) : []),
];

/**
 * special-test BR5, BR7, BR8, BR12: a lot that can take a new sample with a plan (a live APPLICABLE plan) gets the plan of the
 * Default Uji Khusus, or null when no version holds the mark, and the blockers of "Uji merusak sampel". The special plan reads
 * the lot quantity of the visual plan, so the save computes the same key (plan N5). Other lots get neither field.
 */
function specialPlanFields(lot: DecisionLotRow, live: SamplingPlanLot, special: SamplingPlanStandard | null): Pick<DecisionPart, "special_plan" | "special_test_blockers"> {
    const plan = special === null ? null : computeSamplingPlan(live, special, "SPECIAL");
    // The visual plan of the same input is APPLICABLE and a version exists, so the special plan is APPLICABLE too.
    return { special_plan: plan?.state === "APPLICABLE" ? plan : null, special_test_blockers: specialTestBlockers(lot) };
}

/** The optional `sampling_plan` field of a lot or a decision: absent when there is no plan (api.md → state table). */
const samplingPlanField = <T extends QCSamplingPlanDTO>(plan: T | undefined): { sampling_plan?: T } => (plan === undefined ? {} : { sampling_plan: plan });

/**
 * The version that gives the live plans now: the default version (sampling-standard-simplify BR11), with its row id,
 * which a stored plan names, and its calculation input. Null when no version is PUBLISHED.
 */
export type ActiveStandard = { id: string; standard: SamplingPlanStandard } | null;

const toActiveStandard = (row: SamplingStandardRow | undefined): ActiveStandard =>
    row ? { id: row.id, standard: { ...toSamplingPlanStandard(row), is_special_default: row.is_special_default } } : null;

/**
 * One read of the default version and of the version with the mark "Default Uji Khusus", with their matrix (BR11; special-test
 * BR6): three statements, one per table, for both (D09). One version may hold both marks. No date selects them.
 */
async function readDefaultStandards(client: QCClient): Promise<{ active: ActiveStandard; special: ActiveStandard }> {
    const rows = await client.qCSamplingStandard.findMany({
        where: { OR: [{ is_default: true }, { is_special_default: true }] },
        include: samplingStandardInclude,
    });
    return { active: toActiveStandard(rows.find((row) => row.is_default)), special: toActiveStandard(rows.find((row) => row.is_special_default)) };
}

/**
 * The default version that the request already read in its transaction; the answer build then reads it no second time (T15.17).
 * `special` is the version with the mark "Default Uji Khusus" of that read. Without it the answer has no special plan and no blockers.
 */
export type KnownActiveStandard = { active: ActiveStandard; special?: ActiveStandard };

/** All physical boxes of the last count of each lot that is not corrected, in one statement. A count without boxes has no entry. */
async function readBoxTotals(client: QCClient, lotIds: readonly string[]): Promise<Map<string, number>> {
    if (lotIds.length === 0) return new Map();
    const rows = await client.$queryRaw<Array<{ lot_id: string; boxes: number }>>`
        SELECT latest.lot_id::text AS lot_id, SUM(line.box_count)::int AS boxes
        FROM (
            SELECT DISTINCT ON (c.lot_id) c.id, c.lot_id
            FROM qc_counts c
            WHERE c.lot_id = ANY(${[...lotIds]}::uuid[]) AND c.outcome = 'RELEASED'
              AND NOT EXISTS (SELECT 1 FROM qc_incoming_corrections x WHERE x.count_id = c.id)
            ORDER BY c.lot_id, c.created_at DESC, c.id DESC
        ) latest
        JOIN qc_count_box_lines line ON line.count_id = latest.id
        GROUP BY latest.lot_id
    `;
    return new Map(rows.map((row) => [row.lot_id, row.boxes]));
}

type SpecialTestVersion = { slug: string; version_number: number | null; document_code: string; revision: string; name: string };

/** The labels of the versions that the stored special tests name, in one statement; none without a special test (D09). */
async function readSpecialTestVersions(client: QCClient, lots: readonly DecisionLotRow[]): Promise<Map<string, SpecialTestVersion>> {
    const ids = [...new Set(lots.flatMap((lot) => lot.decisions.flatMap((decision) => decision.special_tests.map((test) => test.standard_id))))];
    if (ids.length === 0) return new Map();
    const rows = await client.qCSamplingStandard.findMany({
        where: { id: { in: ids } },
        select: { id: true, slug: true, version_number: true, document_code: true, revision: true, name: true },
    });
    return new Map(rows.map(({ id, ...version }) => [id, version]));
}

/**
 * The plan sources of one loaded Incoming (flow.md → Main flow — plan of a lot, D09). Without `known`, the default version and
 * the version with the mark "Default Uji Khusus" are read once, and only when a lot has HOLD quantity; the stored plans of all
 * decisions come in one statement.
 */
export async function samplingPlanSourceFor(client: QCClient, lots: readonly DecisionLotRow[], known?: KnownActiveStandard): Promise<SamplingPlanSource> {
    const read = known ?? (lots.some((lot) => lot.hold_qty.gt(0)) ? await readDefaultStandards(client) : { active: null, special: null });
    const stored = await readStoredSamplingPlans(client, lots.flatMap((lot) => lot.decisions.map((decision) => decision.id)));
    const boxes = await readBoxTotals(client, lots.map((lot) => lot.id));
    const versions = await readSpecialTestVersions(client, lots);
    return { standard: read.active?.standard ?? null, special: read.special === undefined ? undefined : read.special?.standard ?? null, stored, boxes, versions };
}

/** The version of a stored special test: PUBLISHED or ARCHIVED, so it has its number (CHECK of qc_sampling_standards). */
const versionOf = (row: SpecialTestRow, versions: SamplingPlanSource["versions"]): SpecialTestVersion & { version_number: number } => {
    const version = versions.get(row.standard_id);
    if (!version || version.version_number === null) throw new Error(`the sampling standard ${row.standard_id} of a special test has no version number`);
    return { ...version, version_number: version.version_number };
};

/**
 * One stored special test (special-test api.md → Stored result and read model, BR20): its plan in the form of a stored plan
 * (never provisional, no key), its Jumlah cacat and recommendation, and the Goods Issue of a destructive test, also a reversed one.
 */
const toSpecialTest = (row: SpecialTestRow, issues: readonly IssueRow[], versions: SamplingPlanSource["versions"]): ResponseQCDecisionSpecialTestDTO => {
    const issue = row.destructive ? issues.find((candidate) => candidate.special_test_id === row.id) : undefined;
    const { slug, version_number, document_code, revision, name } = versionOf(row, versions);
    return {
        position: row.position,
        name: row.name,
        destructive: row.destructive,
        sampling_plan: {
            state: "APPLICABLE",
            standard: { slug, version_number, document_code, revision, name },
            level: row.level,
            lot_min: row.lot_min,
            lot_max: row.lot_max,
            // The CHECK keeps lot_qty whole and at most 999,999,999,999, below 2^53 (data.md → Models).
            lot_qty: row.lot_qty.toNumber(),
            is_provisional: false,
            cell_sample_size: row.cell_sample_size,
            cell_ac: row.cell_ac,
            sample_size: row.sample_size,
            ac: row.ac,
            re: row.ac + 1,
            full_inspection: row.full_inspection_reason,
            was_default: row.was_default,
            chosen_reason: row.chosen_reason,
        },
        defect_qty: toQty(row.defect_qty),
        recommendation: row.recommendation,
        issue: issue
            ? { slug: issue.slug, issue_number: issue.issue_number, qty: toQty(sumDecimal(issue.items, (item) => item.issued_qty)), status: issue.status }
            : null,
    };
};

/** The decision fields of one lot in the detail, with its sampling plan. `line` is the PO line of the lot: it gives the unit of the plan (BR16). Only the detail read has `holdActions`. */
export function mapDecisionPart(lot: DecisionLotRow, line: QcItemLine, plans: SamplingPlanSource, holdActions: CurrentHoldActions | undefined): DecisionPart {
    const { live, stored } = lotPlanBasis(lot, line, plans);
    const plan = live ? computeSamplingPlan(live, plans.standard) : stored;
    return {
        decisions: lot.decisions.map((decision) => ({
            slug: decision.slug,
            good_qty: toQty(decision.good_qty),
            reject_qty: toQty(decision.reject_qty),
            reason: decision.reason,
            notes: decision.notes,
            occurred_on: dateOnly(decision.occurred_on),
            created_by: decision.created_by,
            created_at: decision.created_at,
            reversed: decision.corrections.length > 0,
            ...samplingPlanField(plans.stored.get(decision.id)),
            result: decision.result,
            defects: toDecisionDefects(decision.defects),
            sample_defect_qty: decision.defect_qty === null ? null : toQty(decision.defect_qty),
            recommendation: decision.recommendation,
            deviation_reason: decision.deviation_reason,
            recheck_reason: decision.recheck_reason,
            full_inspection: decision.full_inspection,
            checked_qty: decision.checked_qty === null ? null : toQty(decision.checked_qty),
            sample_decision_slug: decision.sample_decision?.slug ?? null,
            ba_number: decision.ba_number,
            held_qty: decision.held_qty === null ? null : toQty(decision.held_qty),
            ba_files: decision.attachments.map((file) => toQcAttachment(file)),
            ...(holdActions && { hold_action: holdActions.get(decision.id) ?? null }),
            // special-test api.md → Stored result and read model: the Goods Issue of a special test shows only under its test.
            samples: decision.issues.filter((issue) => issue.special_test_id === null).map((issue) => ({
                issue_slug: issue.slug, issue_number: issue.issue_number, purpose: issue.purpose, recipient_name: issue.recipient_name,
                purpose_detail: issue.purpose_detail, qty: toQty(sumDecimal(issue.items, (item) => item.issued_qty)), reversed: issue.status === "REVERSED",
            })),
            special_tests: decision.special_tests.map((test) => toSpecialTest(test, decision.issues, plans.versions)),
        })),
        ...samplingPlanField(plan),
        ...(live && plan?.state === "APPLICABLE" && plans.special !== undefined && specialPlanFields(lot, live, plans.special)),
        // special-test BR22: the units of the posted special-test Goods Issues of the lot.
        special_sample_qty: toQty(lot.special_sample_qty),
        special_test_required: lot.item?.special_test_required ?? false,
        quality_status: lot.quality_status,
        stock_place: lot.stock_place,
        // lot-release BR12, BR14: only GOOD in Gudang QC can go to a warehouse, and an open HOLD stops it.
        available_qty: lot.stock_place === "QC_WAREHOUSE" && lot.quality_status === "RELEASE" ? toQty(lot.good_qty.minus(lot.allocated_good_qty)) : 0,
        handed_over_qty: toQty(lot.handed_over_qty),
        total_box_count: plans.boxes.get(lot.id) ?? null,
    };
}
