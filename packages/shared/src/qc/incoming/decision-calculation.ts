import type { QCDecisionRecommendationDTO, QCDecisionResultDTO, QCDefectSourceDTO, QCLotQualityStatusDTO, QCQualityCheckResultDTO } from "../../enums.js";

// Rules of a quality check (docs/modules/qc/lot-inspection/data.md and docs/modules/qc/final-decision/data.md → Calculation rules). Pure functions: the form, the API,
// and the reads call the same ones. They calculate with scaled integers, never with floats (D07).

export type DecisionDefectInput = {
  source: QCDefectSourceDTO;
  defect_qty: number;
  /** The special test of the line (special-test N10). Null or absent: a line of the visual test. */
  special_test_position?: number | null | undefined;
};
/** Re is always Ac + 1, so the rules read Ac only. */
export type DecisionPlan = { sample_size: number; ac: number };
/** A stored special test of a decision: what the REJECT rule reads (special-test BR13). */
export type DecisionSpecialTest = { position: number; destructive: boolean };
/** A special test of a new check with its own plan (special-test BR5, BR9, BR21). */
export type SpecialTestCheck = { total_issue_qty: number; plan: DecisionPlan };

/** One active decision of a lot. A corrected decision and a RECHECK have no effect on the lot, so the caller leaves them out (`activeDecisions`). */
export type LotDecision = {
  result: QCDecisionResultDTO;
  good_qty: number;
  reject_qty: number;
  /** Own Jumlah cacat. Null for a later decision and for a decision from before the release. */
  sample_defect_qty: number | null;
  /** A later decision reads the cacat sampel of the first one (BR44). */
  uses_earlier_sample: boolean;
  recommendation: QCDecisionRecommendationDTO | null;
  defects: readonly DecisionDefectInput[];
  /** The special tests of the decision, by position. Absent: none. */
  special_tests?: readonly DecisionSpecialTest[] | undefined;
};
export type DecisionLot = {
  /** Counted quantity of the lot. */
  lot_qty: number;
  undecided_qty: number;
  /** The units of the posted special-test Goods Issues of the lot (special-test BR22). Absent: 0. */
  special_sample_qty?: number | undefined;
  /** From the oldest to the newest. */
  decisions: readonly LotDecision[];
  /** Null for a lot without a sampling plan (BR42). */
  plan: DecisionPlan | null;
};
/** What QC chose at the end of a quality check. REJECT_LOT rejects the whole undecided lot after a HOLD (final-decision BR13). */
export type QualityCheckEntry = {
  result: QCQualityCheckResultDTO;
  /** Sum of the baris reject of this check. The cacat sampel of the first check, else the cacat sortir. */
  total_reject_qty: number;
  defects: readonly { defect_qty: number }[];
  deviation_reason?: string | undefined;
  /** The special tests of a check that takes a new sample, in their order (special-test BR9). */
  special_tests?: readonly SpecialTestCheck[] | undefined;
};
export type DecisionIssue = { path: (string | number)[]; message: string };

// Quantities have 2 decimals.
const toHundredths = (value: number): bigint => BigInt(value.toFixed(2).replace(".", ""));
const fromHundredths = (value: bigint): number => Number(value) / 100;
const sumHundredths = (values: readonly number[]): bigint => values.reduce((sum, value) => sum + toHundredths(value), 0n);

/** Sum of the baris cacat. With the source SAMPLE it is Jumlah cacat (BR36). */
export function sumDefects(defects: readonly DecisionDefectInput[], source?: QCDefectSourceDTO): number {
  return fromHundredths(sumHundredths(defects.filter((defect) => !source || defect.source === source).map((defect) => defect.defect_qty)));
}

/** BR37: above Ac is at or above Re. */
export function recommendDecision(sampleDefectQty: number, plan: DecisionPlan | null): QCDecisionRecommendationDTO | null {
  if (!plan) return null;
  return sampleDefectQty <= plan.ac ? "ACCEPT" : "HOLD";
}

/** special-test BR9: the positions (1–3) of the special tests whose Jumlah cacat is at or above their Re. */
export function specialTestsAtRe(specialTests: readonly SpecialTestCheck[]): number[] {
  return specialTests.flatMap((test, index) => (test.total_issue_qty > test.plan.ac ? [index + 1] : []));
}

export const QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE = "Jumlah sampel semua uji melebihi sisa lot";

/** special-test BR21: the n unit of the visual test and of every special test add up to more than the undecided quantity. */
export function samplesAboveUndecided(lot: Pick<DecisionLot, "undecided_qty" | "plan">, specialTests: readonly SpecialTestCheck[]): boolean {
  if (!lot.plan) return false;
  const samples = sumHundredths([lot.plan.sample_size, ...specialTests.map((test) => test.plan.sample_size)]);
  return samples > toHundredths(lot.undecided_qty);
}

/** Own Jumlah cacat: `sample_defect_qty` in an answer, `defect_qty` in a row of the database. */
type SampleRow = { result: QCDecisionResultDTO; reversed?: boolean } & ({ sample_defect_qty: number | null } | { defect_qty: unknown });
const hasOwnSample = (row: SampleRow): boolean => ("sample_defect_qty" in row ? row.sample_defect_qty : row.defect_qty) !== null;

/**
 * The decisions that count for the lot, from the oldest to the newest: no corrected one, and no check that a later check replaced. The
 * next check replaces a RECHECK (final-decision BR12). It replaces a HOLD only when it took its own sample (BR34); a Release or a
 * rejection that follows the HOLD keeps it.
 */
export const activeDecisions = <T extends SampleRow>(decisions: readonly T[]): T[] => {
  const kept = decisions.filter((decision) => !decision.reversed);
  return kept.filter((decision, index) => decision.result !== "RECHECK"
    && !(decision.result === "HOLD" && hasOwnSample(decision) && kept.slice(index + 1).some((later) => later.result !== "DECIDED" && hasOwnSample(later))));
};

/**
 * The active decisions that a new check of a held lot starts from: without the open HOLD, which that check replaces (BR34). Null when
 * the lot has no such HOLD. A HOLD of the rest of an older lot has no own sample, so it only ends with a Release.
 */
export function decisionsBeforeRecheck<T extends SampleRow>(active: readonly T[]): T[] | null {
  const newest = active.at(-1);
  return newest?.result === "HOLD" && hasOwnSample(newest) ? active.slice(0, -1) : null;
}

const isFromBeforeRelease = (decision: LotDecision): boolean => decision.sample_defect_qty === null && !decision.uses_earlier_sample;

/**
 * special-test BR13: the lines that make up REJECT. A visual line counts. A special-test line counts only on the decision that took
 * the sample, and only when its test is not destructive; a later decision that reuses the sample only refers to those lines.
 */
export function rejectDefects(decision: Pick<LotDecision, "sample_defect_qty" | "defects" | "special_tests">): DecisionDefectInput[] {
  const counted = new Set(decision.sample_defect_qty === null
    ? []
    : (decision.special_tests ?? []).filter((test) => !test.destructive).map((test) => test.position));
  return decision.defects.filter((defect) => {
    const position = defect.special_test_position ?? null;
    return position === null || counted.has(position);
  });
}

export type LotDecisionTotals = {
  good_qty: number;
  reject_qty: number;
  /** Sum of the baris cacat that make up REJECT (special-test BR13). The REJECT of a decision from before the release counts as covered. */
  covered_defect_qty: number;
};
export function summarizeLotDecisions(decisions: readonly LotDecision[]): LotDecisionTotals {
  return {
    good_qty: fromHundredths(sumHundredths(decisions.map((decision) => decision.good_qty))),
    reject_qty: fromHundredths(sumHundredths(decisions.map((decision) => decision.reject_qty))),
    covered_defect_qty: fromHundredths(sumHundredths(
      decisions.map((decision) => (isFromBeforeRelease(decision) ? decision.reject_qty : sumDefects(rejectDefects(decision)))),
    )),
  };
}

/** The active decision with the cacat sampel of the lot. Without one, the next decision is a first decision (BR44). */
export function findSampleDecision<T extends LotDecision>(decisions: readonly T[]): T | undefined {
  return decisions.find((decision) => decision.sample_defect_qty !== null);
}

/**
 * The recommendation that applies to a check: its own, or the one of the first decision (BR44). Its own is HOLD when the visual test
 * or any special test is at or above its Re (special-test BR9).
 */
export function entryRecommendation(lot: DecisionLot, totalRejectQty: number, specialTests: readonly SpecialTestCheck[] = []): QCDecisionRecommendationDTO | null {
  const sampleDecision = findSampleDecision(lot.decisions);
  if (sampleDecision) return sampleDecision.recommendation;
  const visual = recommendDecision(totalRejectQty, lot.plan);
  return visual === "ACCEPT" && specialTestsAtRe(specialTests).length > 0 ? "HOLD" : visual;
}

/** What the final decision decides (final-decision BR15): REJECT is what no active decision has rejected yet, and GOOD is the rest. */
export function startDecisionQuantities(lot: DecisionLot): { good_qty: number; reject_qty: number } {
  const undecided = toHundredths(lot.undecided_qty);
  const totals = summarizeLotDecisions(lot.decisions);
  const open = toHundredths(totals.covered_defect_qty) - toHundredths(totals.reject_qty);
  const reject = open < 0n ? 0n : open > undecided ? undecided : open;
  return { good_qty: fromHundredths(undecided - reject), reject_qty: fromHundredths(reject) };
}

/** A choice against the sampling plan (final-decision BR12): a Release at or above Re or after a HOLD (BR35), a HOLD below Re, or the rejection of a lot that the plan accepts. */
export function needsDeviationReason(entry: Pick<QualityCheckEntry, "result" | "total_reject_qty" | "special_tests">, lot: DecisionLot): boolean {
  const recommendation = entryRecommendation(lot, entry.total_reject_qty, entry.special_tests);
  if (entry.result === "HOLD") return findSampleDecision(lot.decisions) !== undefined || recommendation !== "HOLD";
  if (entry.result === "RELEASED") return recommendation === "HOLD" || hasOpenHold(lot.decisions);
  return entry.result === "REJECT_LOT" && recommendation === "ACCEPT";
}

/**
 * special-test BR22: the reject and status rules compare with the accepted quantity minus the posted special-test Goods Issues. The
 * count comparison (`rejectedByCount`) keeps the accepted quantity.
 */
const withoutSpecialSamples = (lotQty: number, specialSampleQty = 0): bigint => toHundredths(lotQty) - toHundredths(specialSampleQty);

/**
 * lot-inspection BR47: a lot is rejected without lines only as a whole. A lot that lost goods to GOOD or to a Goods Issue needs the
 * lines of its rest, so QC releases it with them. The posted special-test Goods Issues are out of the whole (special-test BR22).
 */
export const canRejectLot = (lot: DecisionLot): boolean =>
  toHundredths(summarizeLotDecisions(lot.decisions).reject_qty) + toHundredths(lot.undecided_qty) === withoutSpecialSamples(lot.lot_qty, lot.special_sample_qty);

/** Rules of a quality check that need the lot or its plan. The paths are relative to the decision item. */
export function findQualityCheckIssues(entry: QualityCheckEntry, lot: DecisionLot): DecisionIssue[] {
  const issues: DecisionIssue[] = [];
  if (entry.result === "REJECT_LOT" && !canRejectLot(lot)) {
    issues.push({ path: ["result"], message: "Sebagian lot sudah GOOD atau keluar. Pilih Release, lalu isi sisanya sebagai issue" });
  }
  if (!findSampleDecision(lot.decisions) && lot.plan) {
    if (entry.total_reject_qty > lot.plan.sample_size) {
      issues.push({ path: ["total_reject_qty"], message: `Total issue melebihi ${lot.plan.sample_size} unit yang diperiksa` });
    }
  } else if (toHundredths(entry.total_reject_qty) > toHundredths(startDecisionQuantities(lot).good_qty)) {
    issues.push({ path: ["total_reject_qty"], message: "Total issue melebihi jumlah lot yang belum ditolak" });
  }
  if (lot.plan) {
    if (!Number.isInteger(entry.total_reject_qty)) issues.push({ path: ["total_reject_qty"], message: "Total issue harus bilangan bulat" });
    entry.defects.forEach((defect, index) => {
      if (!Number.isInteger(defect.defect_qty)) issues.push({ path: ["defects", index, "defect_qty"], message: "Jumlah harus bilangan bulat" });
    });
  }
  if (!entry.deviation_reason?.trim() && needsDeviationReason(entry, lot)) issues.push({ path: ["deviation_reason"], message: "Alasan wajib diisi" });
  return issues;
}

/** lot-inspection BR53: the newest active decision is a HOLD. Any later active decision ends it. */
export function hasOpenHold(decisions: readonly Pick<LotDecision, "result">[]): boolean {
  return decisions.at(-1)?.result === "HOLD";
}

/**
 * Quality status of a lot (BR50, lot-release BR6). Null before a decision gives one. `specialSampleQty`: the posted special-test
 * Goods Issues of the lot; REJECT is the whole rest after them (special-test BR22).
 */
export function lotQualityStatus(lotQty: number, decisions: readonly LotDecision[], specialSampleQty = 0): QCLotQualityStatusDTO | null {
  if (hasOpenHold(decisions)) return "HOLD";
  const { good_qty, reject_qty } = summarizeLotDecisions(decisions);
  if (reject_qty > 0 && toHundredths(reject_qty) === withoutSpecialSamples(lotQty, specialSampleQty)) return "REJECT";
  return good_qty > 0 ? "RELEASE" : null;
}
