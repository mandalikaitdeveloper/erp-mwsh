import type { QCDecisionRecommendationDTO, QCDecisionResultDTO, QCDefectSourceDTO, QCLotQualityStatusDTO } from "../../enums.js";

// Rules of a quality decision (docs/modules/qc/lot-inspection/data.md → Calculation rules). Pure functions: the form, the API,
// and the reads call the same ones. They calculate with scaled integers, never with floats (D07).

export type DecisionDefectInput = { source: QCDefectSourceDTO; defect_qty: number };
/** Re is always Ac + 1, so the rules read Ac only. */
export type DecisionPlan = { sample_size: number; ac: number };

/** One active decision of a lot. A corrected decision is not active, so the caller leaves it out. */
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
};
export type DecisionLot = {
  /** Counted quantity of the lot. */
  lot_qty: number;
  undecided_qty: number;
  /** From the oldest to the newest. */
  decisions: readonly LotDecision[];
  /** Null for a lot without a sampling plan (BR42). */
  plan: DecisionPlan | null;
};
export type DecisionEntry = {
  result: QCDecisionResultDTO;
  good_qty?: number | undefined;
  reject_qty?: number | undefined;
  no_defects?: boolean | undefined;
  defects?: readonly DecisionDefectInput[] | undefined;
  deviation_reason?: string | undefined;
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

const isFromBeforeRelease = (decision: LotDecision): boolean => decision.sample_defect_qty === null && !decision.uses_earlier_sample;

export type LotDecisionTotals = {
  good_qty: number;
  reject_qty: number;
  /** Sum of the baris cacat. The REJECT of a decision from before the release counts as covered. */
  covered_defect_qty: number;
};
export function summarizeLotDecisions(decisions: readonly LotDecision[]): LotDecisionTotals {
  return {
    good_qty: fromHundredths(sumHundredths(decisions.map((decision) => decision.good_qty))),
    reject_qty: fromHundredths(sumHundredths(decisions.map((decision) => decision.reject_qty))),
    covered_defect_qty: fromHundredths(sumHundredths(
      decisions.map((decision) => (isFromBeforeRelease(decision) ? decision.reject_qty : sumDefects(decision.defects))),
    )),
  };
}

/** The active decision with the cacat sampel of the lot. Without one, the next decision is a first decision (BR44). */
export function findSampleDecision<T extends LotDecision>(decisions: readonly T[]): T | undefined {
  return decisions.find((decision) => decision.sample_defect_qty !== null);
}

/** The recommendation that applies to an entry: its own, or the one of the first decision (BR44). */
export function entryRecommendation(lot: DecisionLot, defects: readonly DecisionDefectInput[]): QCDecisionRecommendationDTO | null {
  const sampleDecision = findSampleDecision(lot.decisions);
  return sampleDecision ? sampleDecision.recommendation : recommendDecision(sumDefects(defects, "SAMPLE"), lot.plan);
}

/** BR39: at or above Re, the first decision can only be a HOLD. */
export function isHoldRequired(lot: DecisionLot, defects: readonly DecisionDefectInput[]): boolean {
  return !findSampleDecision(lot.decisions) && entryRecommendation(lot, defects) === "HOLD";
}

/** Highest total REJECT of the lot with the new baris cacat (BR47). The rejection of the whole lot has no limit. */
export function rejectLimit(lot: DecisionLot, defects: readonly DecisionDefectInput[]): number {
  return fromHundredths(toHundredths(summarizeLotDecisions(lot.decisions).covered_defect_qty) + toHundredths(sumDefects(defects)));
}

/** Values that the form fills in (BR38): REJECT is what no active decision has rejected yet, and GOOD is the rest. */
export function startDecisionQuantities(lot: DecisionLot, defects: readonly DecisionDefectInput[]): { good_qty: number; reject_qty: number } {
  const undecided = toHundredths(lot.undecided_qty);
  const open = toHundredths(rejectLimit(lot, defects)) - toHundredths(summarizeLotDecisions(lot.decisions).reject_qty);
  const reject = open < 0n ? 0n : open > undecided ? undecided : open;
  return { good_qty: fromHundredths(undecided - reject), reject_qty: fromHundredths(reject) };
}

// Totals of the lot after the save.
function totalsAfter(entry: DecisionEntry, lot: DecisionLot): { good: bigint; reject: bigint; isWholeLotRejected: boolean } {
  const totals = summarizeLotDecisions(lot.decisions);
  const good = toHundredths(totals.good_qty) + toHundredths(entry.good_qty ?? 0);
  const reject = toHundredths(totals.reject_qty) + toHundredths(entry.reject_qty ?? 0);
  return { good, reject, isWholeLotRejected: reject > 0n && reject === toHundredths(lot.lot_qty) };
}

/** A decision against the recommendation (BR40), or a HOLD that its own cacat sampel do not recommend (BR49). */
export function needsDeviationReason(entry: DecisionEntry, lot: DecisionLot): boolean {
  const defects = entry.defects ?? [];
  if (entry.result === "HOLD") return !isHoldRequired(lot, defects);
  const recommendation = entryRecommendation(lot, defects);
  const { good, isWholeLotRejected } = totalsAfter(entry, lot);
  if (recommendation === "HOLD") return good > 0n;
  if (recommendation === "ACCEPT") return isWholeLotRejected || good > toHundredths(lot.lot_qty) - toHundredths(rejectLimit(lot, defects));
  return false;
}

/**
 * Rules of an entry that need the lot or its plan. The paths are relative to the decision item. The caller first answers
 * `isHoldRequired` for a decided result, because that refusal has its own code.
 */
export function findDecisionIssues(entry: DecisionEntry, lot: DecisionLot): DecisionIssue[] {
  const issues: DecisionIssue[] = [];
  const defects = entry.defects ?? [];
  const sampleDefects = defects.filter((defect) => defect.source === "SAMPLE");

  if (findSampleDecision(lot.decisions)) {
    if (entry.no_defects) issues.push({ path: ["no_defects"], message: "Cacat sampel lot ini sudah dicatat di keputusan pertama" });
    defects.forEach((defect, index) => {
      if (defect.source === "SAMPLE") issues.push({ path: ["defects", index, "source"], message: "Cacat sampel lot ini sudah dicatat di keputusan pertama" });
    });
  } else if (!entry.no_defects && sampleDefects.length === 0) {
    issues.push({ path: ["defects"], message: "Isi cacat sampel atau pilih tidak ada cacat" });
  } else if (lot.plan && sumDefects(sampleDefects) > lot.plan.sample_size) {
    issues.push({ path: ["defects"], message: `Jumlah cacat melebihi ${lot.plan.sample_size} unit yang diperiksa` });
  }

  if (lot.plan) {
    defects.forEach((defect, index) => {
      if (!Number.isInteger(defect.defect_qty)) issues.push({ path: ["defects", index, "defect_qty"], message: "Jumlah cacat harus bilangan bulat" });
    });
  }

  if (entry.result === "DECIDED") {
    const { reject, isWholeLotRejected } = totalsAfter(entry, lot);
    if (!isWholeLotRejected && reject > toHundredths(rejectLimit(lot, defects))) {
      issues.push({ path: ["reject_qty"], message: "Jumlah REJECT melebihi cacat yang dicatat. Tambah cacat sortir" });
    }
  }

  if (!entry.deviation_reason?.trim() && needsDeviationReason(entry, lot)) {
    issues.push({ path: ["deviation_reason"], message: "Alasan wajib diisi" });
  }
  return issues;
}

/** BR53: the newest active decision is a HOLD. Any later active decision ends it. */
export function hasOpenHold(decisions: readonly Pick<LotDecision, "result">[]): boolean {
  return decisions.at(-1)?.result === "HOLD";
}

/** Quality status of a lot (BR50, lot-release BR6). Null before a decision gives one. */
export function lotQualityStatus(lotQty: number, decisions: readonly LotDecision[]): QCLotQualityStatusDTO | null {
  if (hasOpenHold(decisions)) return "HOLD";
  const { good_qty, reject_qty } = summarizeLotDecisions(decisions);
  if (reject_qty > 0 && toHundredths(reject_qty) === toHundredths(lotQty)) return "REJECT";
  return good_qty > 0 ? "RELEASE" : null;
}
