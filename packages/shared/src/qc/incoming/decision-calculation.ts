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
export type SpecialTestCheck = { total_issue_qty: number; plan: DecisionPlan; destructive?: boolean | undefined };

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
/** One stored check of a lot, also a corrected one and a "Cek ulang": what the carried issue reads (full-inspection BR19). */
export type LotCheck = LotDecision & { reversed?: boolean | undefined; deviation_reason: string | null };
export type DecisionLot = {
  /** Counted quantity of the lot. */
  lot_qty: number;
  undecided_qty: number;
  /** The units of the posted special-test Goods Issues of the lot (special-test BR22). Absent: 0. */
  special_sample_qty?: number | undefined;
  /** The issues of every "Cek ulang" that count for REJECT (`recheckIssues`, full-inspection BR19). Absent: 0. */
  carried_issue_qty?: number | undefined;
  /** The part of the carried issues that no final decision has posted yet. Those units stay in the lot. Absent: 0. */
  waiting_issue_qty?: number | undefined;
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
  /** "Sortir 100%": a HOLD that orders the sort of the rest (full-inspection BR2). */
  full_inspection?: boolean | undefined;
  /** "Jumlah diperiksa" of a sort result (full-inspection BR6). Present only on the Release that ends an ordered HOLD. */
  checked_qty?: number | undefined;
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

/** full-inspection BR14: a sort cannot check a characteristic that only a destructive test shows. */
export function destructiveTestAtRe(specialTests: readonly SpecialTestCheck[]): boolean {
  return specialTestsAtRe(specialTests.filter((test) => test.destructive)).length > 0;
}

/** full-inspection BR4: a sort needs a sample of its own plan, and units that the sample did not cover. Null: no plan or no own sample. */
export const offersFullSort = (sampleSize: number | null, undecidedQty: number): boolean =>
  sampleSize !== null && toHundredths(sampleSize) < toHundredths(undecidedQty);

export const QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE = "Jumlah sampel semua uji melebihi sisa lot";

/** full-inspection BR19: the undecided units that the next check can take. The waiting issues of a "Cek ulang" are set apart. */
export const quantityToCheck = (lot: Pick<DecisionLot, "undecided_qty" | "waiting_issue_qty">): number =>
  fromHundredths(toHundredths(lot.undecided_qty) - toHundredths(lot.waiting_issue_qty ?? 0));

/** special-test BR21: the n unit of the visual test and of every special test add up to more than the units that the check can take. */
export function samplesAboveUndecided(lot: Pick<DecisionLot, "undecided_qty" | "waiting_issue_qty" | "plan">, specialTests: readonly SpecialTestCheck[]): boolean {
  if (!lot.plan) return false;
  const samples = sumHundredths([lot.plan.sample_size, ...specialTests.map((test) => test.plan.sample_size)]);
  return samples > toHundredths(quantityToCheck(lot));
}

/** Own Jumlah cacat: `sample_defect_qty` in an answer, `defect_qty` in a row of the database. */
type SampleRow = { result: QCDecisionResultDTO; reversed?: boolean } & ({ sample_defect_qty: number | null } | { defect_qty: unknown });
const hasOwnSample = (row: SampleRow): boolean => ("sample_defect_qty" in row ? row.sample_defect_qty : row.defect_qty) !== null;
/** A later check with its own sample replaced this HOLD (final-decision BR34). `kept`: the checks that are not corrected. */
const isReplacedHold = (row: SampleRow, index: number, kept: readonly SampleRow[]): boolean => row.result === "HOLD" && hasOwnSample(row)
  && kept.slice(index + 1).some((later) => later.result !== "DECIDED" && hasOwnSample(later));

/**
 * The decisions that count for the lot, from the oldest to the newest: no corrected one, and no check that a later check replaced. The
 * next check replaces a RECHECK (final-decision BR12). It replaces a HOLD only when it took its own sample (BR34); a Release or a
 * rejection that follows the HOLD keeps it.
 */
export const activeDecisions = <T extends SampleRow>(decisions: readonly T[]): T[] => {
  const kept = decisions.filter((decision) => !decision.reversed);
  return kept.filter((decision, index) => decision.result !== "RECHECK" && !isReplacedHold(decision, index, kept));
};

/**
 * full-inspection BR19: the "Cek ulang" whose issues stay in REJECT, from the oldest to the newest. A corrected one does not count. One
 * without a reason is from before the rule. "Cek lagi" replaces its HOLD and every "Cek ulang" before that HOLD.
 */
export function carriedRechecks<T extends SampleRow & { deviation_reason: string | null }>(checks: readonly T[]): T[] {
  const kept = checks.filter((check) => !check.reversed);
  return kept.slice(kept.map(isReplacedHold).lastIndexOf(true) + 1).filter((check) => check.result === "RECHECK" && Boolean(check.deviation_reason?.trim()));
}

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

/**
 * full-inspection BR19: the two values of `DecisionLot` from the checks of a lot, from the oldest to the newest. A new check that replaces
 * an open HOLD ("Cek lagi") uses 0 for both instead.
 */
export function recheckIssues(checks: readonly LotCheck[]): { carried_issue_qty: number; waiting_issue_qty: number } {
  const carried = carriedRechecks(checks);
  const newestDecided = checks.map((check) => check.result === "DECIDED" && !check.reversed).lastIndexOf(true);
  const waiting = carried.filter((check) => checks.indexOf(check) > newestDecided);
  const issueQty = (rows: readonly LotCheck[]): number => fromHundredths(sumHundredths(rows.map((row) => sumDefects(rejectDefects(row)))));
  return { carried_issue_qty: issueQty(carried), waiting_issue_qty: issueQty(waiting) };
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

/**
 * What the final decision decides (final-decision BR15): REJECT is what no active decision has rejected yet, with the issues of each
 * "Cek ulang" (full-inspection BR19), and GOOD is the rest.
 */
export function startDecisionQuantities(lot: DecisionLot): { good_qty: number; reject_qty: number } {
  const undecided = toHundredths(lot.undecided_qty);
  const totals = summarizeLotDecisions(lot.decisions);
  const open = toHundredths(totals.covered_defect_qty) + toHundredths(lot.carried_issue_qty ?? 0) - toHundredths(totals.reject_qty);
  const reject = open < 0n ? 0n : open > undecided ? undecided : open;
  return { good_qty: fromHundredths(undecided - reject), reject_qty: fromHundredths(reject) };
}

/**
 * A choice against the sampling plan (final-decision BR12): a Release at or above Re or after a HOLD (BR35), a HOLD below Re, or the
 * rejection of a lot that the plan accepts. A sort result needs none (full-inspection BR7). "Sortir 100%" with a destructive test at
 * its Re needs one (full-inspection BR14).
 */
export function needsDeviationReason(
  entry: Pick<QualityCheckEntry, "result" | "total_reject_qty" | "special_tests" | "full_inspection" | "checked_qty">, lot: DecisionLot,
): boolean {
  if (entry.checked_qty !== undefined) return false;
  if (entry.full_inspection && destructiveTestAtRe(entry.special_tests ?? [])) return true;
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

const REASON_REQUIRED: DecisionIssue = { path: ["deviation_reason"], message: "Alasan wajib diisi" };

/** The units that a "Cek ulang" takes out of the next check: its issues, and the sample of each destructive test (full-inspection BR19). */
const takenByRecheck = (entry: QualityCheckEntry): bigint =>
  sumHundredths([entry.total_reject_qty, ...(entry.special_tests ?? []).map((test) => (test.destructive ? test.plan.sample_size : test.total_issue_qty))]);

/**
 * full-inspection BR15: a new sample must not replace a result at or above Re, and a "Cek ulang" below Re needs a reason.
 * BR19: a "Cek ulang" must leave units to check. The rules are apart from `findQualityCheckIssues`, because a request saved before
 * them must still replay.
 */
export function findRecheckIssues(entry: QualityCheckEntry, lot: DecisionLot): DecisionIssue[] {
  if (entry.result !== "RECHECK") return [];
  if (recommendDecision(entry.total_reject_qty, lot.plan) === "HOLD" || specialTestsAtRe(entry.special_tests ?? []).length > 0) {
    return [{ path: ["result"], message: "Issue sudah mencapai batas tolak. Sampel baru tidak boleh menggantikannya." }];
  }
  if (takenByRecheck(entry) >= toHundredths(quantityToCheck(lot))) {
    return [{ path: ["result"], message: "Semua sisa lot sudah menjadi issue, jadi tidak ada yang bisa dicek ulang." }];
  }
  return entry.deviation_reason?.trim() ? [] : [REASON_REQUIRED];
}

const quantityText = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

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
  if (entry.checked_qty !== undefined) {
    const rest = startDecisionQuantities(lot).good_qty;
    if (toHundredths(entry.checked_qty) !== toHundredths(rest)) {
      issues.push({ path: ["checked_qty"], message: `Jumlah diperiksa harus ${quantityText.format(rest)}` });
    }
  }
  if (!entry.deviation_reason?.trim() && needsDeviationReason(entry, lot)) issues.push(REASON_REQUIRED);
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
