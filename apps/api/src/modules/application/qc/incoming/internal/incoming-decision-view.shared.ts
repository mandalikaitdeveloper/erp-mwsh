import type { Prisma } from "@prisma/client";
import { dateOnly, toQty, type QCClient } from "../../internal/qc.shared.js";
import { computeSamplingPlan, type SamplingPlanStandard } from "../../internal/sampling-plan.calc.utils.js";
import { readDefaultSamplingStandard, readStoredSamplingPlans, toSamplingPlanStandard } from "../../internal/sampling-standard.shared.js";
import type { QCSamplingPlanDTO, QCSamplingPlanStoredDTO, ResponseQCIncomingDTO } from "../incoming.schema.js";

// The decision part of an Incoming lot: what the detail loads for it, its sampling plan, and how it answers both. The
// count part is in incoming-count-view.shared.ts. incoming-read.shared.ts joins the two parts.

export const decisionLotInclude = {
    decisions: { orderBy: [{ created_at: "asc" }, { id: "asc" }], include: { corrections: { select: { id: true } } } },
} satisfies Prisma.QCLotInclude;

type DecisionLotRow = Prisma.QCLotGetPayload<{ include: typeof decisionLotInclude }>;
type DecisionPart = Pick<NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number], "decisions" | "sampling_plan">;

/** The sources of the sampling plans of one detail: the default version, read once, and the stored plans of its decisions. */
export type SamplingPlanSource = { standard: SamplingPlanStandard | null; stored: ReadonlyMap<string, QCSamplingPlanStoredDTO> };

/**
 * The plan of one lot (api.md → state table). A lot without HOLD quantity shows the stored plan of its latest decision
 * that is not corrected, or none (row 1). A lot with HOLD gets the live plan with its key (rows 2 to 6): from
 * `accepted_qty` after the count, else from `received_qty`, marked provisional (BR8).
 */
function lotSamplingPlan(lot: DecisionLotRow, unit: string | null, source: SamplingPlanSource): QCSamplingPlanDTO | undefined {
    if (!lot.hold_qty.gt(0)) {
        const latest = lot.decisions.filter((decision) => decision.corrections.length === 0).at(-1);
        return latest ? source.stored.get(latest.id) : undefined;
    }
    const counted = lot.counted_at !== null;
    return computeSamplingPlan({ unit, quantity: (counted ? lot.accepted_qty : lot.received_qty).toFixed(2), is_counted: counted }, source.standard);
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

/**
 * The plan sources of one loaded Incoming (flow.md → Main flow — plan of a lot, D09). Without `known`, the default
 * version is read once, and only when a lot has HOLD quantity; the stored plans of all decisions come in one statement.
 */
export async function samplingPlanSourceFor(client: QCClient, lots: readonly DecisionLotRow[], known?: KnownActiveStandard): Promise<SamplingPlanSource> {
    const active = known ? known.active : lots.some((lot) => lot.hold_qty.gt(0)) ? await readDefaultStandard(client) : null;
    const stored = await readStoredSamplingPlans(client, lots.flatMap((lot) => lot.decisions.map((decision) => decision.id)));
    return { standard: active?.standard ?? null, stored };
}

/** The decision fields of one lot in the detail, with its sampling plan. `unit` is the unit of the plan. */
export function mapDecisionPart(lot: DecisionLotRow, unit: string | null, plans: SamplingPlanSource): DecisionPart {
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
        })),
        ...samplingPlanField(lotSamplingPlan(lot, unit, plans)),
    };
}
