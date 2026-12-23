import { activeDecisions, summarizeLotDecisions } from "./decision-calculation.js";
import { lotSteps, rejectedByCount } from "./final-decision-calculation.js";
import type { QCInspectionStatusDTO, QCPackingLineDTO, QCSamplingPlanStoredDTO, ResponseQCIncomingDTO, ResponseQCInspectionFormDTO } from "./incoming.schema.js";

// The values of the print "Pemeriksaan Barang Datang" (docs/modules/qc/form-templates/flow.md → Results of the inspection form). A pure
// function: the detail read calls it, and the print only formats its result (FA10).

type LotResponse = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];
type CountResponse = LotResponse["counts"][number];
type DecisionResponse = LotResponse["decisions"][number];
type Plan = Pick<QCSamplingPlanStoredDTO, "sample_size" | "ac" | "re">;
type SpecialTest = { name: string; position: number; destructive: boolean; defect_qty: number; sampling_plan: Plan };

type FormCount = Pick<CountResponse, "outcome" | "reversed" | "actual_qty" | "occurred_on" | "reason" | "note" | "ba_number" | "opened_box_count">
  & { box_lines: readonly { box_count: number }[] };
type FormDecision = Pick<
  DecisionResponse,
  | "result" | "reversed" | "good_qty" | "reject_qty" | "sample_defect_qty" | "sample_decision_slug" | "recommendation" | "defects" | "occurred_on"
  | "deviation_reason" | "notes" | "ba_number"
> & { sampling_plan?: Plan | undefined; special_tests?: readonly SpecialTest[] | undefined };

/** What the form reads from a lot of the detail. The counts and the decisions are from the oldest to the newest. */
export type InspectionFormLot = Pick<LotResponse, "received_qty" | "hold_qty"> & {
  counted_at: Date | string | null;
  counts: readonly FormCount[];
  decisions: readonly FormDecision[];
  corrections: readonly Pick<LotResponse["corrections"][number], "kind">[];
  packing_lines?: readonly QCPackingLineDTO[] | undefined;
};

type LotQuantities = { good_qty: number; issue_qty: number };

/** BR15: the count against the received quantity. A Cek ulang is not a result. */
function quantityResult(receivedQty: number, count: FormCount | undefined): ResponseQCInspectionFormDTO["quantity"] {
  if (!count || count.outcome === "RECHECK") return null;
  const missing = rejectedByCount(receivedQty, count.actual_qty);
  // The same exact difference, read from the other side.
  const surplus = rejectedByCount(count.actual_qty, receivedQty);
  return { result: missing > 0 ? "SHORT" : surplus > 0 ? "OVER" : "MATCH", difference_qty: missing + surplus, is_hold: count.outcome === "HOLD" };
}

/** BR16: a test passes below its Re. */
const plannedResult = (defect_qty: number, { sample_size, ac, re }: Plan) =>
  ({ result: defect_qty < re ? "PASSED" as const : "ABOVE_LIMIT" as const, defect_qty, sample_size, ac, re });

/** BR16–BR18: both tests come from the newest active decision with an own sample. A lot from before the sample was only checked. */
function testResults(active: readonly FormDecision[]): Pick<ResponseQCInspectionFormDTO, "visual_test" | "special_tests"> {
  if (active.length === 0) return { visual_test: null, special_tests: null };
  const sample = active.filter((decision) => decision.sample_defect_qty !== null).at(-1);
  const defectQty = sample?.sample_defect_qty ?? null;
  return {
    visual_test: defectQty !== null && sample?.sampling_plan ? plannedResult(defectQty, sample.sampling_plan) : { result: "CHECKED", defect_qty: defectQty },
    special_tests: (sample?.special_tests ?? []).map((test) => ({ name: test.name, ...plannedResult(test.defect_qty, test.sampling_plan) })),
  };
}

/** BR20: the sums of the final decisions of a decided lot, else null. The stock balance is not used: a warehouse receipt lowers it. */
function decidedQuantities(lot: InspectionFormLot, active: readonly FormDecision[]): LotQuantities | null {
  const finals = active.filter((decision) => decision.result === "DECIDED");
  if (finals.length === 0 || lot.hold_qty > 0) return null;
  const { good_qty, reject_qty } = summarizeLotDecisions(finals.map((decision) => ({ ...decision, uses_earlier_sample: decision.sample_decision_slug !== null })));
  return { good_qty, issue_qty: reject_qty };
}

/** BR19: the first row of flow.md that applies. */
function statusOf(lot: InspectionFormLot, count: FormCount | undefined, decided: LotQuantities | null): QCInspectionStatusDTO {
  if (decided) return decided.good_qty === 0 ? "ISSUE" : decided.issue_qty > 0 ? "PARTIAL_RELEASE" : "RELEASE";
  // A6: no goods are left to decide.
  if (count?.outcome === "RELEASED" && count.actual_qty === 0) return "ISSUE";
  const steps = lotSteps(lot);
  if (steps.count === "HOLD" || steps.quality === "HOLD") return "HOLD";
  return steps.final === "READY" ? "WAITING_FINAL_DECISION" : "INCOMPLETE";
}

const boxTotal = (lines: readonly { box_count: number }[] = []): number | null => (lines.length === 0 ? null : lines.reduce((sum, line) => sum + line.box_count, 0));

/** The entries that have a text, in their order. */
const texts = (values: readonly (string | null | undefined)[]): string[] => values.flatMap((value) => (value?.trim() ? [value] : []));

/** BR22: the lists of Catatan. The count comes first, and the notes of Keputusan Akhir are not a check note. */
function remarks(count: FormCount | undefined, active: readonly FormDecision[]): Pick<ResponseQCInspectionFormDTO, "ba_numbers" | "release_reasons" | "notes"> {
  const holds = active.filter((decision) => decision.result === "HOLD");
  const releases = active.filter((decision) => decision.result === "RELEASED");
  const checks = active.filter((decision) => decision.result !== "DECIDED");
  // A count from before the boxes has its typed reason as its note (lot-inspection BR43), so that reason is no release reason.
  const countReason = count?.outcome === "RELEASED" && count.opened_box_count !== null ? count.reason : null;
  return {
    ba_numbers: texts([count?.outcome === "HOLD" ? count.ba_number : null, ...holds.map((hold) => hold.ba_number)]),
    release_reasons: texts([countReason, ...releases.map((release) => release.deviation_reason)]),
    notes: texts([count?.note, ...checks.map((check) => check.notes)]),
  };
}

/** The newest day of the active checks. A lot from before the checks has the day of its newest decision. */
function inspectionDay(count: FormCount | undefined, active: readonly FormDecision[]): string | undefined {
  const checks = active.filter((decision) => decision.result !== "DECIDED" || decision.sample_defect_qty !== null);
  // YYYY-MM-DD sorts as text.
  return [...(count ? [count] : []), ...checks].map((check) => check.occurred_on).sort().at(-1) ?? active.at(-1)?.occurred_on;
}

/**
 * The inspection form of one lot, or null when it has none (BR13): its receipt was corrected, or no active check has a result. Only
 * the newest count that is not corrected and the active decisions count (BR24).
 */
export function buildInspectionForm(lot: InspectionFormLot): ResponseQCInspectionFormDTO | null {
  if (lot.corrections.some((correction) => correction.kind === "RECEIVE")) return null;
  const count = lot.counts.filter((row) => !row.reversed).at(-1);
  const active = activeDecisions(lot.decisions);
  const quantity = quantityResult(lot.received_qty, count);
  const inspected_on = inspectionDay(count, active);
  if ((quantity === null && active.length === 0) || inspected_on === undefined) return null;
  const decided = decidedQuantities(lot, active);
  return {
    quantity,
    ...testResults(active),
    status: statusOf(lot, count, decided),
    good_qty: decided?.good_qty ?? null,
    issue_qty: decided?.issue_qty ?? null,
    inspected_on,
    box_count: boxTotal(count?.box_lines) ?? boxTotal(lot.packing_lines),
    opened_box_count: count?.opened_box_count ?? null,
    ...remarks(count, active),
  };
}
