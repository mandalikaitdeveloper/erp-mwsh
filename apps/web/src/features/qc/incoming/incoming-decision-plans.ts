import type { QCSamplingPlanDTO, ResponseQCIncomingSamplingPlansDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { formatNumber } from "@/lib/utils";

// "Keputusan Kualitas" version choice (docs/modules/qc/sampling-standard-simplify/ui.md). A choice "" is the default.
export type DecisionStandard = { slug: string; name: string };
// The confirmed plans of each chosen version: the read that the dialog showed (L461).
export type VersionReads = Readonly<Record<string, ResponseQCIncomingSamplingPlansDTO>>;

/**
 * True when two reads of one version give the shown lot the same plan key. The key holds the name and the default mark. Each save
 * decides one lot, so another lot that leaves the read does not change the plan of this one.
 */
export const sameLotPlan = (a: ResponseQCIncomingSamplingPlansDTO, b: ResponseQCIncomingSamplingPlansDTO, lotSlug: string): boolean => {
  const keyOf = (read: ResponseQCIncomingSamplingPlansDTO) => read.lots.find(lot => lot.lot_slug === lotSlug)?.sampling_plan.plan_key;
  return keyOf(a) === keyOf(b);
};

/** The version name; a plan stored before sampling-standard-simplify has no name, so it shows its number. */
export const samplingVersionName = (standard: { version_number: number; name?: string }): string =>
  standard.name ?? `Versi ${formatNumber(standard.version_number)}`;

/** BR11: every live plan of the detail uses the default version, so the first applicable plan names it. */
export function decisionDefaultStandard(plans: readonly (QCSamplingPlanDTO | undefined)[]): DecisionStandard | null {
  const plan = plans.find(entry => entry?.state === "APPLICABLE");
  return plan?.state === "APPLICABLE" ? { slug: plan.standard.slug, name: samplingVersionName(plan.standard) } : null;
}

/**
 * The plan that a lot line shows and sends. BR12: only a lot whose default plan applies carries a chosen version; a lot
 * without a plan keeps its default plan. A chosen version without a confirmed plan for the lot leaves the lot without
 * a plan, so the submit stops before the request.
 */
export function decisionLotPlan(
  defaultPlan: QCSamplingPlanDTO | undefined, choice: string, reads: VersionReads, lotSlug: string,
): { plan: QCSamplingPlanDTO | undefined; chosen: boolean } {
  if (choice === "" || defaultPlan?.state !== "APPLICABLE") return { plan: defaultPlan, chosen: false };
  const plan = reads[choice]?.lots.find(lot => lot.lot_slug === lotSlug)?.sampling_plan;
  // The API refuses a version for a lot whose plan does not apply (409), so such a lot stays on the default.
  return plan?.state === "NOT_APPLICABLE" ? { plan: defaultPlan, chosen: false } : { plan, chosen: true };
}

/**
 * BR13, AC18: the choice that a confirmed snapshot keeps. A choice equal to the confirmed default is the default (""),
 * and so is a version that left PUBLISHED. The dialog settles every choice with it: at the acceptance of a snapshot, and
 * at the answer of each choice read.
 */
export const settleChoice = (choice: string, defaultSlug: string | undefined, gone: ReadonlySet<string> = new Set()): string =>
  choice === defaultSlug || gone.has(choice) ? "" : choice;

/** AC18: the read of a chosen version that left PUBLISHED (archived, or deleted) answers 409 or 404. */
export const isSamplingVersionGone = (error: unknown): boolean =>
  error instanceof ApiClientError && (apiErrorCode(error) === "SAMPLING_STANDARD_NOT_PUBLISHED" || error.status === 404);
