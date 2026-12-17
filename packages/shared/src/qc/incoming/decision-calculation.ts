import type { QCDecisionRecommendationDTO, QCDecisionResultDTO, QCDefectSourceDTO, QCLotQualityStatusDTO, QCQualityCheckResultDTO } from "../../enums.js";

// Rules of a quality check (docs/modules/qc/lot-inspection/data.md and docs/modules/qc/final-decision/data.md → Calculation rules). Pure functions: the form, the API,
// and the reads call the same ones. They calculate with scaled integers, never with floats (D07).

export type DecisionDefectInput = { source: QCDefectSourceDTO; defect_qty: number };
/** Re is always Ac + 1, so the rules read Ac only. */
export type DecisionPlan = { sample_size: number; ac: number };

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
/** What QC chose at the end of a quality check. REJECT_LOT rejects the whole undecided lot after a HOLD (final-decision BR13). */
export type QualityCheckEntry = {
  result: QCQualityCheckResultDTO;
  /** Sum of the baris reject of this check. The cacat sampel of the first check, else the cacat sortir. */
  total_reject_qty: number;
  defects: readonly { defect_qty: number }[];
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

/** The decisions that count for the lot: no corrected one, and no RECHECK, because the next check replaces it (final-decision BR12). */
export const activeDecisions = <T extends { result: QCDecisionResultDTO; reversed?: boolean }>(decisions: readonly T[]): T[] =>
  decisions.filter((decision) => decision.result !== "RECHECK" && !decision.reversed);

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

/** The recommendation that applies to a check: its own, or the one of the first decision (BR44). */
export function entryRecommendation(lot: DecisionLot, totalRejectQty: number): QCDecisionRecommendationDTO | null {
  const sampleDecision = findSampleDecision(lot.decisions);
  return sampleDecision ? sampleDecision.recommendation : recommendDecision(totalRejectQty, lot.plan);
}

/** What the final decision decides (final-decision BR15): REJECT is what no active decision has rejected yet, and GOOD is the rest. */
export function startDecisionQuantities(lot: DecisionLot): { good_qty: number; reject_qty: number } {
  const undecided = toHundredths(lot.undecided_qty);
  const totals = summarizeLotDecisions(lot.decisions);
  const open = toHundredths(totals.covered_defect_qty) - toHundredths(totals.reject_qty);
  const reject = open < 0n ? 0n : open > undecided ? undecided : open;
  return { good_qty: fromHundredths(undecided - reject), reject_qty: fromHundredths(reject) };
}

/** A choice against the sampling plan (final-decision BR12): a Release at or above Re, a HOLD below it, or the rejection of a lot that the plan accepts. */
export function needsDeviationReason(entry: Pick<QualityCheckEntry, "result" | "total_reject_qty">, lot: DecisionLot): boolean {
  const recommendation = entryRecommendation(lot, entry.total_reject_qty);
  if (entry.result === "HOLD") return findSampleDecision(lot.decisions) !== undefined || recommendation !== "HOLD";
  if (entry.result === "RELEASED") return recommendation === "HOLD";
  return entry.result === "REJECT_LOT" && recommendation === "ACCEPT";
}

/**
 * lot-inspection BR47: a lot is rejected without lines only as a whole. A lot that lost goods to GOOD or to a Goods Issue needs the
 * lines of its rest, so QC releases it with them.
 */
export const canRejectLot = (lot: DecisionLot): boolean =>
  toHundredths(summarizeLotDecisions(lot.decisions).reject_qty) + toHundredths(lot.undecided_qty) === toHundredths(lot.lot_qty);

/** Rules of a quality check that need the lot or its plan. The paths are relative to the decision item. */
export function findQualityCheckIssues(entry: QualityCheckEntry, lot: DecisionLot): DecisionIssue[] {
  const issues: DecisionIssue[] = [];
  if (entry.result === "REJECT_LOT" && !canRejectLot(lot)) {
    issues.push({ path: ["result"], message: "Sebagian lot sudah GOOD atau keluar. Pilih Release, lalu isi sisanya sebagai reject" });
  }
  if (!findSampleDecision(lot.decisions) && lot.plan) {
    if (entry.total_reject_qty > lot.plan.sample_size) {
      issues.push({ path: ["total_reject_qty"], message: `Total reject melebihi ${lot.plan.sample_size} unit yang diperiksa` });
    }
  } else if (toHundredths(entry.total_reject_qty) > toHundredths(startDecisionQuantities(lot).good_qty)) {
    issues.push({ path: ["total_reject_qty"], message: "Total reject melebihi jumlah lot yang belum ditolak" });
  }
  if (lot.plan) {
    if (!Number.isInteger(entry.total_reject_qty)) issues.push({ path: ["total_reject_qty"], message: "Total reject harus bilangan bulat" });
    entry.defects.forEach((defect, index) => {
      if (!Number.isInteger(defect.defect_qty)) issues.push({ path: ["defects", index, "defect_qty"], message: "Jumlah harus bilangan bulat" });
    });
  }
  if (!entry.deviation_reason?.trim() && needsDeviationReason(entry, lot)) issues.push({ path: ["deviation_reason"], message: "Alasan wajib diisi" });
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
