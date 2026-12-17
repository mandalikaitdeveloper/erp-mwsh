import { describe, expect, test } from "bun:test";
import {
  activeDecisions, decisionsBeforeRecheck, entryRecommendation, findQualityCheckIssues, hasOpenHold, lotQualityStatus, needsDeviationReason, recommendDecision,
  startDecisionQuantities, sumDefects, summarizeLotDecisions, type DecisionDefectInput, type DecisionLot, type LotDecision, type QualityCheckEntry,
} from "./decision-calculation.js";

// The golden cases are in apps/api/src/test/golden/lot-decision.json (T13, ADR 0019). Ac 7 / Re 8.
const PLAN = { sample_size: 80, ac: 7 };
const sample = (...quantities: number[]): DecisionDefectInput[] => quantities.map((defect_qty) => ({ source: "SAMPLE", defect_qty }));
const sorting = (...quantities: number[]): DecisionDefectInput[] => quantities.map((defect_qty) => ({ source: "SORTING", defect_qty }));

const first = (good_qty: number, reject_qty: number, defects: DecisionDefectInput[] = [], recommendation: LotDecision["recommendation"] = "ACCEPT"): LotDecision => ({
  result: "DECIDED", good_qty, reject_qty, sample_defect_qty: sumDefects(defects, "SAMPLE"), uses_earlier_sample: false, recommendation, defects,
});
const later = (good_qty: number, reject_qty: number, defects: DecisionDefectInput[] = []): LotDecision => ({
  result: "DECIDED", good_qty, reject_qty, sample_defect_qty: null, uses_earlier_sample: true, recommendation: null, defects,
});
const hold = (decision: LotDecision): LotDecision => ({ ...decision, result: "HOLD", good_qty: 0, reject_qty: 0 });
const legacy = (good_qty: number, reject_qty: number): LotDecision => ({
  result: "DECIDED", good_qty, reject_qty, sample_defect_qty: null, uses_earlier_sample: false, recommendation: null, defects: [],
});

const lotOf = (lot_qty: number, decisions: LotDecision[] = [], plan: DecisionLot["plan"] = PLAN): DecisionLot => {
  const decided = decisions.reduce((sum, item) => sum + item.good_qty + item.reject_qty, 0);
  return { lot_qty, undecided_qty: lot_qty - decided, decisions, plan };
};
/** HOLD of AC45: 9 cacat sampel on a lot of 1.000. */
const HELD = lotOf(1_000, [hold(first(0, 0, sample(9), "HOLD"))]);
const check = (result: QualityCheckEntry["result"], quantities: number[] = [], deviation_reason?: string): QualityCheckEntry =>
  ({ result, total_reject_qty: sumDefects(sample(...quantities)), defects: quantities.map((defect_qty) => ({ defect_qty })), deviation_reason });
const issuePaths = (entry: QualityCheckEntry, lot: DecisionLot): string[] => findQualityCheckIssues(entry, lot).map((issue) => issue.path.join("."));

describe("recommendation (BR36, BR37, BR42, BR44)", () => {
  test("Ac accepts, Re holds, and a lot without a plan has none", () => {
    expect(recommendDecision(7, PLAN)).toBe("ACCEPT");
    expect(recommendDecision(8, PLAN)).toBe("HOLD");
    expect(recommendDecision(5, null)).toBeNull();
  });

  test("a later check keeps the recommendation of the first one", () => {
    expect(entryRecommendation(HELD, 0)).toBe("HOLD");
    expect(entryRecommendation(lotOf(1_000), 0)).toBe("ACCEPT");
  });
});

describe("what the final decision decides (final-decision BR15)", () => {
  test("the rest of a lot, with the cacat that no decision rejected yet", () => {
    expect(startDecisionQuantities(lotOf(1_000, [first(597, 3, sample(3))]))).toEqual({ good_qty: 400, reject_qty: 0 });
    expect(startDecisionQuantities(HELD)).toEqual({ good_qty: 991, reject_qty: 9 });
    // A decision from before the release covers its own ISSUE (A15).
    expect(startDecisionQuantities(lotOf(1_000, [legacy(500, 10)]))).toEqual({ good_qty: 490, reject_qty: 0 });
  });

  test("ISSUE is never above the undecided quantity, or below 0", () => {
    expect(startDecisionQuantities(lotOf(10, [hold(first(0, 0, sample(15)))], null))).toEqual({ good_qty: 0, reject_qty: 10 });
    expect(startDecisionQuantities(lotOf(1_000, [...HELD.decisions, later(0, 990)]))).toEqual({ good_qty: 10, reject_qty: 0 });
  });
});

describe("typed reason (final-decision BR12)", () => {
  const reason = (entry: QualityCheckEntry, lot: DecisionLot) => needsDeviationReason(entry, lot);
  test("a Release at or above Re, and a HOLD below it", () => {
    expect(reason(check("RELEASED", [7]), lotOf(1_000))).toBe(false);
    expect(reason(check("RELEASED", [8]), lotOf(1_000))).toBe(true);
    expect(reason(check("HOLD", [7]), lotOf(1_000))).toBe(true);
    expect(reason(check("HOLD", [8]), lotOf(1_000))).toBe(false);
  });

  test("after a HOLD each Release needs it (BR35), and the rejection of the lot only below Re", () => {
    expect(reason(check("RELEASED"), HELD)).toBe(true);
    expect(reason(check("REJECT_LOT"), HELD)).toBe(false);
    const below = lotOf(1_000, [hold(first(0, 0, sample(3)))]);
    expect(reason(check("RELEASED"), below)).toBe(true);
    expect(reason(check("REJECT_LOT"), below)).toBe(true);
  });

  test("Cek ulang never needs it, and without a plan only a HOLD does", () => {
    expect(reason(check("RECHECK", [80]), lotOf(1_000))).toBe(false);
    expect(reason(check("RELEASED", [5]), lotOf(100, [], null))).toBe(false);
    expect(reason(check("HOLD", [5]), lotOf(100, [], null))).toBe(true);
  });
});

describe("rules of a check (final-decision BR9–BR13)", () => {
  test("with a plan Total Issue is whole and at most n unit", () => {
    expect(issuePaths(check("RECHECK", [40, 40]), lotOf(1_000))).toEqual([]);
    expect(issuePaths(check("RECHECK", [40, 41]), lotOf(1_000))).toEqual(["total_reject_qty"]);
    expect(issuePaths(check("RELEASED", [1.5]), lotOf(1_000))).toEqual(["total_reject_qty", "defects.0.defect_qty"]);
    expect(issuePaths(check("RELEASED", [1.5]), lotOf(100, [], null))).toEqual([]);
  });

  test("without a plan, and after a HOLD, Total Issue is at most what is left", () => {
    expect(issuePaths(check("RELEASED", [100]), lotOf(100, [], null))).toEqual([]);
    expect(issuePaths(check("RELEASED", [100.01]), lotOf(100, [], null))).toEqual(["total_reject_qty"]);
    expect(issuePaths(check("RELEASED", [991], "Sudah disortir"), HELD)).toEqual([]);
    expect(issuePaths(check("RELEASED", [992], "Sudah disortir"), HELD)).toEqual(["total_reject_qty"]);
  });

  test("the rejection of the lot needs the whole lot (lot-inspection BR47)", () => {
    expect(issuePaths(check("REJECT_LOT"), HELD)).toEqual([]);
    expect(issuePaths(check("REJECT_LOT"), lotOf(1_000, [first(600, 0, []), hold(later(0, 0))]))).toContain("result");
    // 5 of the 1.000 left before the check, so 995 is not the whole lot.
    expect(issuePaths(check("REJECT_LOT"), { ...HELD, undecided_qty: 995 })).toContain("result");
  });

  test("a missing or blank reason is refused at its field", () => {
    expect(issuePaths(check("RELEASED", [9]), lotOf(1_000))).toEqual(["deviation_reason"]);
    expect(issuePaths(check("RELEASED", [9], "  "), lotOf(1_000))).toEqual(["deviation_reason"]);
    expect(issuePaths(check("RELEASED", [9], "Cacat ringan"), lotOf(1_000))).toEqual([]);
  });

  test("a corrected decision and a Cek ulang have no effect on the lot", () => {
    const row = (result: LotDecision["result"], sample_defect_qty: number | null = 0, reversed = false) => ({ result, sample_defect_qty, reversed });
    const rows = [row("RECHECK"), row("HOLD", 9, true), row("RELEASED")];
    expect(activeDecisions(rows)).toEqual([rows[2]!]);
    // final-decision BR34: a new sample replaces the HOLD, also when it ends in a Cek ulang. Without a new sample the HOLD stays.
    expect(activeDecisions([row("HOLD", 9), row("RECHECK", 2)])).toEqual([]);
    expect(activeDecisions([row("HOLD", 9), row("HOLD", 8)])).toEqual([row("HOLD", 8)]);
    expect(activeDecisions([row("HOLD", 9), row("RELEASED", null)])).toHaveLength(2);
    expect(activeDecisions([row("HOLD", 9), row("RECHECK", 2, true)])).toEqual([row("HOLD", 9)]);
    expect(decisionsBeforeRecheck([row("DECIDED", null), row("HOLD", 9)])).toEqual([row("DECIDED", null)]);
    expect([decisionsBeforeRecheck([row("HOLD", null)]), decisionsBeforeRecheck([row("RELEASED")]), decisionsBeforeRecheck([])]).toEqual([null, null, null]);
  });
});

describe("open HOLD and quality status (BR50, BR53, lot-release BR6)", () => {
  const status = (lot_qty: number, decisions: readonly LotDecision[]) => lotQualityStatus(lot_qty, decisions);

  test("D15: a sorted lot is RELEASE, a rejected lot is ISSUE", () => {
    expect(status(1_000, HELD.decisions)).toBe("HOLD");
    expect(status(1_000, [...HELD.decisions, later(900, 100, sorting(91))])).toBe("RELEASE");
    expect(status(1_000, [...HELD.decisions, later(0, 1_000)])).toBe("REJECT");
  });

  test("D16: the corrections after a HOLD", () => {
    const [holdDecision] = HELD.decisions as [LotDecision];
    expect(hasOpenHold([holdDecision, later(0, 991)])).toBe(false);
    expect(status(1_000, [holdDecision, later(0, 991)])).toBeNull();
    expect(hasOpenHold([holdDecision])).toBe(true);
    expect(status(1_000, [holdDecision])).toBe("HOLD");
  });

  test("a HOLD of the rest wins over the GOOD part; a lot without a decision has no status", () => {
    expect(status(1_000, [first(600, 0), hold(later(0, 0))])).toBe("HOLD");
    expect(status(1_000, [])).toBeNull();
    expect(hasOpenHold([])).toBe(false);
    expect(status(0, [])).toBeNull();
  });

  test("the totals of a lot", () => {
    expect(summarizeLotDecisions([legacy(500, 10), first(100.1, 0.2, sample(0.1, 0.2), null)])).toEqual({ good_qty: 600.1, reject_qty: 10.2, covered_defect_qty: 10.3 });
  });
});
