import type { Prisma } from "@prisma/client";
import { activeDecisions, decisionsBeforeRecheck } from "@erp/shared/qc/incoming/decision-calculation";
import { decisionDefectSelect, toDecisionDefects } from "../../internal/decision-defect.shared.js";
import { lotPlanInput } from "../../internal/lot-unit.shared.js";
import { dateOnly, sumDecimal, toQcAttachment, toQty, type QCClient, type QcItemLine } from "../../internal/qc.shared.js";
import { computeSamplingPlan, type SamplingPlanStandard } from "../../internal/sampling-plan.calc.utils.js";
import { readDefaultSamplingStandard, readStoredSamplingPlans, toSamplingPlanStandard } from "../../internal/sampling-standard.shared.js";
import type { QCSamplingPlanDTO, QCSamplingPlanStoredDTO, ResponseQCIncomingDTO } from "../incoming.schema.js";

// The decision part of an Incoming lot: what the detail loads for it, its sampling plan, and how it answers both. The
// count part is in incoming-count-view.shared.ts. incoming-read.shared.ts joins the two parts.

export const decisionLotInclude = {
    incoming: { select: { coverage_rule: true } },
    decisions: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            corrections: { select: { id: true } },
            sample_decision: { select: { slug: true } },
            defects: { orderBy: { position: "asc" }, select: decisionDefectSelect },
            attachments: { where: { deleted_at: null }, orderBy: [{ created_at: "asc" }, { id: "asc" }] },
            issues: {
                orderBy: { issue_number: "asc" },
                select: { slug: true, issue_number: true, purpose: true, recipient_name: true, purpose_detail: true, status: true, items: { select: { issued_qty: true } } },
            },
        },
    },
} satisfies Prisma.QCLotInclude;

type DecisionLotRow = Prisma.QCLotGetPayload<{ include: typeof decisionLotInclude }>;
type DecisionPart = Pick<
    NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number],
    "decisions" | "sampling_plan" | "quality_status" | "stock_place" | "available_qty" | "handed_over_qty" | "total_box_count"
>;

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
 * plans of a chosen version, and the save all ask this function, so their keys match.
 */
export const planQuantity = (lot: { counted_at: Date | null; received_qty: Prisma.Decimal; accepted_qty: Prisma.Decimal; hold_qty: Prisma.Decimal }, active: readonly SampleSource[]) => ({
    quantity: (lot.counted_at === null ? lot.received_qty : sampledQuantity(lot, active)).toFixed(2),
    is_counted: lot.counted_at !== null,
});

/**
 * The input of `computeSamplingPlan` for one lot (BR16): `planQuantity` is in the PO line unit, and `lotPlanInput` turns it into the unit
 * that the plan reads, the item unit when only that one is `PCS`. The detail, the plans of a chosen version, and the save all ask this
 * function, so their keys match.
 */
export const planInput = (line: QcItemLine, lot: Parameters<typeof planQuantity>[0], active: readonly SampleSource[]) => {
    const { quantity, is_counted } = planQuantity(lot, active);
    return { ...lotPlanInput(line, quantity), is_counted };
};

/**
 * What the decision part of one detail reads next to its lots: the default version, read once, the stored plans of its decisions,
 * and the boxes of the last count per lot (lot-release BR11).
 */
export type SamplingPlanSource = { standard: SamplingPlanStandard | null; stored: ReadonlyMap<string, QCSamplingPlanStoredDTO>; boxes: ReadonlyMap<string, number> };

/**
 * The plan of one lot (api.md → state table). A lot without HOLD quantity shows the stored plan of its latest decision
 * that is not corrected, or none (row 1). An undecided rest after a first decision shows the stored plan of that decision
 * without a key, because the next decision copies it (lot-inspection BR44). Another undecided lot, and a held lot that can start a new
 * check (final-decision BR34), gets the live plan with its key (rows 2 to 6): from the sampled quantity after the count, else from `received_qty`, marked provisional (BR8).
 */
function lotSamplingPlan(lot: DecisionLotRow, line: QcItemLine, source: SamplingPlanSource): QCSamplingPlanDTO | undefined {
    const decided = activeDecisions(lot.decisions.filter((decision) => decision.corrections.length === 0));
    const active = lot.hold_qty.gt(0) ? decisionsBeforeRecheck(decided) ?? decided : decided;
    const shown = lot.hold_qty.gt(0) ? active.find((decision) => decision.defect_qty !== null) : active.at(-1);
    if (shown) return source.stored.get(shown.id);
    if (!lot.hold_qty.gt(0)) return undefined;
    return computeSamplingPlan(planInput(line, lot, active), source.standard);
}

/** The optional `sampling_plan` field of a lot or a decision: absent when there is no plan (api.md → state table). */
const samplingPlanField = <T extends QCSamplingPlanDTO>(plan: T | undefined): { sampling_plan?: T } => (plan === undefined ? {} : { sampling_plan: plan });

/**
 * The version that gives the live plans now: the default version (sampling-standard-simplify BR11), with its row id,
 * which a stored plan names, and its calculation input. Null when no version is PUBLISHED.
 */
export type ActiveStandard = { id: string; standard: SamplingPlanStandard } | null;

/** One read of the default version with its matrix (BR11): three statements, one per table. No date selects it. */
async function readDefaultStandard(client: QCClient): Promise<ActiveStandard> {
    const row = await readDefaultSamplingStandard(client);
    return row ? { id: row.id, standard: toSamplingPlanStandard(row) } : null;
}

/** The default version that the request already read in its transaction; the answer build then reads it no second time (T15.17). */
export type KnownActiveStandard = { active: ActiveStandard };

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

/**
 * The plan sources of one loaded Incoming (flow.md → Main flow — plan of a lot, D09). Without `known`, the default
 * version is read once, and only when a lot has HOLD quantity; the stored plans of all decisions come in one statement.
 */
export async function samplingPlanSourceFor(client: QCClient, lots: readonly DecisionLotRow[], known?: KnownActiveStandard): Promise<SamplingPlanSource> {
    const active = known ? known.active : lots.some((lot) => lot.hold_qty.gt(0)) ? await readDefaultStandard(client) : null;
    const stored = await readStoredSamplingPlans(client, lots.flatMap((lot) => lot.decisions.map((decision) => decision.id)));
    const boxes = await readBoxTotals(client, lots.map((lot) => lot.id));
    return { standard: active?.standard ?? null, stored, boxes };
}

/** The decision fields of one lot in the detail, with its sampling plan. `line` is the PO line of the lot: it gives the unit of the plan (BR16). */
export function mapDecisionPart(lot: DecisionLotRow, line: QcItemLine, plans: SamplingPlanSource): DecisionPart {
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
            sample_decision_slug: decision.sample_decision?.slug ?? null,
            ba_number: decision.ba_number,
            held_qty: decision.held_qty === null ? null : toQty(decision.held_qty),
            ba_files: decision.attachments.map((file) => toQcAttachment(file)),
            samples: decision.issues.map((issue) => ({
                issue_slug: issue.slug, issue_number: issue.issue_number, purpose: issue.purpose, recipient_name: issue.recipient_name,
                purpose_detail: issue.purpose_detail, qty: toQty(sumDecimal(issue.items, (item) => item.issued_qty)), reversed: issue.status === "REVERSED",
            })),
        })),
        ...samplingPlanField(lotSamplingPlan(lot, line, plans)),
        quality_status: lot.quality_status,
        stock_place: lot.stock_place,
        // lot-release BR12, BR14: only GOOD in Gudang QC can go to a warehouse, and an open HOLD stops it.
        available_qty: lot.stock_place === "QC_WAREHOUSE" && lot.quality_status === "RELEASE" ? toQty(lot.good_qty.minus(lot.allocated_good_qty)) : 0,
        handed_over_qty: toQty(lot.handed_over_qty),
        total_box_count: plans.boxes.get(lot.id) ?? null,
    };
}
