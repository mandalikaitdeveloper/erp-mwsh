import { describe, expect, test } from "bun:test";
import {
  activeDecisions, decisionsBeforeRecheck, destructiveTestAtRe, entryRecommendation, findQualityCheckIssues, findRecheckIssues, hasOpenHold, lotQualityStatus, needsDeviationReason, offersFullSort,
  QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE, recommendDecision, samplesAboveUndecided, specialTestsAtRe, startDecisionQuantities, sumDefects,
  summarizeLotDecisions, type DecisionDefectInput, type DecisionLot, type LotDecision, type QualityCheckEntry,
  quantityToCheck, recheckIssues, type LotCheck,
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

// special-test: docs/modules/qc/special-test/README.md (BR9, BR13, BR14, BR21, BR22). L1 is 1.000 PCS, counted, with the visual
// plan "Umum AQL 4,0" (n 80, Ac 7 / Re 8) and the Default Uji Khusus "Uji Khusus AQL 1,0" (n 13, Ac 0 / Re 1).
describe("special tests (special-test BR9, BR13, BR14, BR21, BR22)", () => {
  const SPECIAL_PLAN = { sample_size: 13, ac: 0 };
  const visual = (...quantities: number[]): DecisionDefectInput[] => sample(...quantities);
  const ofTest = (position: number, ...quantities: number[]): DecisionDefectInput[] =>
    quantities.map((defect_qty) => ({ source: "SAMPLE", defect_qty, special_test_position: position }));
  const withTests = (decision: LotDecision, tests: { position: number; destructive: boolean }[]): LotDecision => ({ ...decision, special_tests: tests });
  const specialCheck = (total_issue_qty: number, plan = SPECIAL_PLAN) => ({ total_issue_qty, plan });

  test("AC19: visual Jumlah cacat 3 (Ac 7) and a special test with Jumlah cacat 1 (Ac 0) recommend HOLD and name the test", () => {
    const tests = [specialCheck(1)];

    expect(entryRecommendation(lotOf(1_000), 3, tests)).toBe("HOLD");
    expect(specialTestsAtRe(tests)).toEqual([1]);
    expect(needsDeviationReason({ ...check("RELEASED", [3]), special_tests: tests }, lotOf(1_000))).toBe(true);
  });

  test("AC20: visual Jumlah cacat 3 and a special test with Total Issue 0 recommend Terima, so a Release needs no reason", () => {
    const tests = [specialCheck(0)];

    expect(entryRecommendation(lotOf(1_000), 3, tests)).toBe("ACCEPT");
    expect(specialTestsAtRe(tests)).toEqual([]);
    expect(needsDeviationReason({ ...check("RELEASED", [3]), special_tests: tests }, lotOf(1_000))).toBe(false);
    expect(findQualityCheckIssues({ ...check("RELEASED", [3]), special_tests: tests }, lotOf(1_000))).toEqual([]);
  });

  test("BR9: the visual test alone at Re still holds, and the second test is named by its position", () => {
    expect(entryRecommendation(lotOf(1_000), 8, [specialCheck(0)])).toBe("HOLD");
    expect(specialTestsAtRe([specialCheck(0), specialCheck(2, { sample_size: 20, ac: 1 })])).toEqual([2]);
    // A lot without a plan has no recommendation (BR8: it has no special test either).
    expect(entryRecommendation(lotOf(100, [], null), 0, [specialCheck(1)])).toBeNull();
  });

  test("AC30: visual baris issue 3 and a non-destructive test with baris issue 2 give REJECT 5 after a Release", () => {
    const released = withTests(first(0, 0, [...visual(3), ...ofTest(1, 2)]), [{ position: 1, destructive: false }]);
    const lot = lotOf(1_000, [{ ...released, result: "RELEASED" }]);

    expect(startDecisionQuantities(lot)).toEqual({ good_qty: 995, reject_qty: 5 });
  });

  test("AC31, AC32: a destructive test of 13 pcs with baris issue 1 is out of REJECT, and the sorting base is 984", () => {
    const decision = withTests(first(0, 0, [...visual(3), ...ofTest(1, 1)], "HOLD"), [{ position: 1, destructive: true }]);
    // 1.000 − 13 destroyed = 987 undecided; REJECT = the visual 3; base = 987 − 3 = 984.
    const lot: DecisionLot = { lot_qty: 1_000, undecided_qty: 987, special_sample_qty: 13, decisions: [{ ...decision, result: "RELEASED" }], plan: PLAN };

    expect(startDecisionQuantities(lot)).toEqual({ good_qty: 984, reject_qty: 3 });
    expect(startDecisionQuantities({ ...lot, decisions: [hold(decision)] })).toEqual({ good_qty: 984, reject_qty: 3 });
  });

  test("BR13: the lines of a later decision that reuses the sample are references, counted once on the sample owner", () => {
    const owner = withTests(first(0, 0, [...visual(3), ...ofTest(1, 2)], "HOLD"), [{ position: 1, destructive: false }]);
    const reference = withTests(later(0, 0, [...ofTest(1, 2), ...sorting(4)]), [{ position: 1, destructive: false }]);
    // Owner: 3 visual + 2 special; the later decision adds its 4 sortir lines only.
    const lot = lotOf(1_000, [hold(owner), { ...reference, result: "RELEASED" }]);

    expect(startDecisionQuantities(lot)).toEqual({ good_qty: 991, reject_qty: 9 });
    expect(summarizeLotDecisions(lot.decisions).covered_defect_qty).toBe(9);
  });

  test("AC41: after 13 destroyed units, Tolak seluruh lot rejects the 987 left and the lot status is REJECT (987 + 13 = 1.000)", () => {
    const held = hold(withTests(first(0, 0, [...visual(3), ...ofTest(1, 1)], "HOLD"), [{ position: 1, destructive: true }]));
    const lot: DecisionLot = { lot_qty: 1_000, undecided_qty: 987, special_sample_qty: 13, decisions: [held], plan: PLAN };

    expect(issuePaths(check("REJECT_LOT"), lot)).toEqual([]);
    expect(lotQualityStatus(1_000, [held, later(0, 987)], 13)).toBe("REJECT");
    // Without the special balance the rule stays as today: 987 is not the whole lot.
    expect(issuePaths(check("REJECT_LOT"), { ...lot, special_sample_qty: undefined })).toContain("result");
    expect(lotQualityStatus(1_000, [held, later(0, 987)])).toBeNull();
  });

  test("AC41 after AC35: the corrected Cek ulang keeps its 13 destroyed units, and a new HOLD still compares with 1.000 − 13", () => {
    const newHold = hold(first(0, 0, visual(9), "HOLD"));
    const lot: DecisionLot = { lot_qty: 1_000, undecided_qty: 987, special_sample_qty: 13, decisions: [newHold], plan: PLAN };

    expect(issuePaths(check("REJECT_LOT"), lot)).toEqual([]);
    // 12 more units left by another Goods Issue: 975 is not the whole rest of 987.
    expect(issuePaths(check("REJECT_LOT"), { ...lot, undecided_qty: 975 })).toContain("result");
  });

  test("AC29 (BR21): on a counted lot of 30, the visual 13 and two special tests of 13 (39) are refused; one special test (26) passes", () => {
    const lot = lotOf(30, [], { sample_size: 13, ac: 1 });

    expect(samplesAboveUndecided(lot, [specialCheck(0), specialCheck(0)])).toBe(true);
    expect(samplesAboveUndecided(lot, [specialCheck(0)])).toBe(false);
    expect(samplesAboveUndecided({ ...lot, undecided_qty: 26 }, [specialCheck(0)])).toBe(false);
    expect(samplesAboveUndecided({ ...lot, undecided_qty: 25 }, [specialCheck(0)])).toBe(true);
    expect(QC_SPECIAL_SAMPLE_ABOVE_LOT_MESSAGE).toBe("Jumlah sampel semua uji melebihi sisa lot");
  });
});

describe("full inspection of the quality check (full-inspection BR3, BR4, BR6, BR7, BR14)", () => {
  const visual3 = { total_issue_qty: 0, plan: { sample_size: 13, ac: 0 } };
  const sort = (checked_qty: number, issues: number): QualityCheckEntry =>
    ({ result: "RELEASED", total_reject_qty: issues, defects: issues > 0 ? [{ defect_qty: issues }] : [], checked_qty });
  const after = (lot: DecisionLot, issues: number): DecisionLot =>
    ({ ...lot, decisions: [...lot.decisions, { ...later(0, 0, sorting(...(issues > 0 ? [issues] : []))), result: "RELEASED" }] });

  test("AC7, AC8: the checked quantity is the rest 991, with no reason; another number names 991", () => {
    expect(findQualityCheckIssues(sort(991, 91), HELD)).toEqual([]);
    expect(needsDeviationReason(sort(991, 91), HELD)).toBe(false);
    for (const wrong of [990, 992, 1_000, 990.99]) {
      expect(findQualityCheckIssues(sort(wrong, 91), HELD)).toEqual([{ path: ["checked_qty"], message: "Jumlah diperiksa harus 991" }]);
    }
    expect(startDecisionQuantities(after(HELD, 91))).toEqual({ good_qty: 900, reject_qty: 100 });
  });

  test("AC9: 0 issues leave 991 and 9; 992 issues are refused", () => {
    expect(findQualityCheckIssues(sort(991, 0), HELD)).toEqual([]);
    expect(startDecisionQuantities(after(HELD, 0))).toEqual({ good_qty: 991, reject_qty: 9 });
    expect(issuePaths(sort(991, 992), HELD)).toEqual(["total_reject_qty"]);
  });

  test("AC22: 20 of 80, then 150 of 980, give 830 and 170", () => {
    const held = lotOf(1_000, [hold(first(0, 0, sample(20), "HOLD"))]);
    expect(findQualityCheckIssues(sort(980, 150), held)).toEqual([]);
    expect(startDecisionQuantities(after(held, 150))).toEqual({ good_qty: 830, reject_qty: 170 });
  });

  test("AC24: 987 undecided after 13 destroyed units, minus 3 issues, leaves 984 to sort", () => {
    const held: DecisionLot = {
      lot_qty: 1_000, undecided_qty: 987, special_sample_qty: 13, plan: PLAN,
      decisions: [{
        ...hold(first(0, 0, [...sample(3), { source: "SAMPLE", defect_qty: 1, special_test_position: 1 }], "HOLD")), special_tests: [{ position: 1, destructive: true }],
      }],
    };
    expect(findQualityCheckIssues(sort(984, 0), held)).toEqual([]);
    expect(issuePaths(sort(987, 0), held)).toEqual(["checked_qty"]);
  });

  test("a rest with decimals is exact (D07)", () => {
    const held = lotOf(10.3, [hold(first(0, 0, sample(0.1)))], null);
    expect(findQualityCheckIssues(sort(10.2, 0), held)).toEqual([]);
    expect(findQualityCheckIssues(sort(10.21, 0), held)).toEqual([{ path: ["checked_qty"], message: "Jumlah diperiksa harus 10,2" }]);
  });

  test("AC4 (BR3): Sortir 100% below Re needs a reason, as a Hold; at Re it needs none", () => {
    expect(issuePaths({ ...check("HOLD", [3]), full_inspection: true }, lotOf(1_000))).toEqual(["deviation_reason"]);
    expect(issuePaths({ ...check("HOLD", [3], "Cacat kritis"), full_inspection: true }, lotOf(1_000))).toEqual([]);
    expect(issuePaths({ ...check("HOLD", [9]), full_inspection: true }, lotOf(1_000))).toEqual([]);
  });

  test("AC17 (BR14): a destructive test at its Re needs a reason for Sortir 100%, and not for a plain Hold", () => {
    const failed = { ...visual3, total_issue_qty: 1 };
    const held = (destructive: boolean, full_inspection?: boolean): QualityCheckEntry =>
      ({ ...check("HOLD", [3]), special_tests: [{ ...failed, destructive }], ...(full_inspection && { full_inspection }) });
    expect(destructiveTestAtRe([{ ...failed, destructive: true }])).toBe(true);
    expect(destructiveTestAtRe([{ ...failed, destructive: false }, { ...visual3, destructive: true }, failed])).toBe(false);
    expect(issuePaths(held(true, true), lotOf(1_000))).toEqual(["deviation_reason"]);
    expect(issuePaths({ ...held(true, true), deviation_reason: "Sortir visual saja" }, lotOf(1_000))).toEqual([]);
    expect(issuePaths(held(false, true), lotOf(1_000))).toEqual([]);
    expect(issuePaths(held(true), lotOf(1_000))).toEqual([]);
  });

  test("AC29 (BR4): no offer without a plan or an own sample, or when the sample is the whole rest", () => {
    expect(offersFullSort(80, 1_000)).toBe(true);
    expect(offersFullSort(80, 80.01)).toBe(true);
    expect(offersFullSort(80, 80)).toBe(false);
    expect(offersFullSort(80, 9)).toBe(false);
    expect(offersFullSort(null, 1_000)).toBe(false);
  });
});

describe("Cek ulang of the quality check (full-inspection BR15)", () => {
  const recheckPaths = (entry: QualityCheckEntry, lot = lotOf(1_000)) => findRecheckIssues(entry, lot).map((issue) => issue.path.join("."));

  test("AC18: 8 issues refuse it, also with a reason; 7 with a reason pass", () => {
    expect(findRecheckIssues(check("RECHECK", [8], "Salah ambil sampel"), lotOf(1_000)))
      .toEqual([{ path: ["result"], message: "Issue sudah mencapai batas tolak. Sampel baru tidak boleh menggantikannya." }]);
    expect(recheckPaths(check("RECHECK", [8]))).toEqual(["result"]);
    expect(recheckPaths(check("RECHECK", [7], "Salah ambil sampel"))).toEqual([]);
  });

  test("AC19: 3 issues without a reason, or with a blank one, are refused at the reason", () => {
    expect(findRecheckIssues(check("RECHECK", [3]), lotOf(1_000))).toEqual([{ path: ["deviation_reason"], message: "Alasan wajib diisi" }]);
    expect(recheckPaths(check("RECHECK", [3], "  "))).toEqual(["deviation_reason"]);
  });

  test("a special test at its Re refuses it, destructive or not", () => {
    for (const destructive of [true, false]) {
      const tests = [{ total_issue_qty: 1, plan: { sample_size: 13, ac: 0 }, destructive }];
      expect(recheckPaths({ ...check("RECHECK", [], "Salah catat"), special_tests: tests })).toEqual(["result"]);
    }
  });

  test("a lot without a plan has no Re, so only the reason is needed", () => {
    expect(recheckPaths(check("RECHECK", [20], "Salah catat"), lotOf(1_000, [], null))).toEqual([]);
    expect(recheckPaths(check("RECHECK", [20]), lotOf(1_000, [], null))).toEqual(["deviation_reason"]);
  });

  test("every other result has no such rule, and the rules of today do not change (N2)", () => {
    for (const result of ["HOLD", "RELEASED", "REJECT_LOT"] as const) expect(recheckPaths(check(result, [20]))).toEqual([]);
    expect(needsDeviationReason(check("RECHECK", [20]), lotOf(1_000))).toBe(false);
    expect(findQualityCheckIssues(check("RECHECK", [20]), lotOf(1_000))).toEqual([]);
    expect(needsDeviationReason(check("RELEASED", [91]), HELD)).toBe(true);
  });
});

describe("issues of a Cek ulang stay in REJECT (full-inspection BR19)", () => {
  const REASON = "Sampel pertama tidak acak";
  const recheck = (quantity: number, rest: Partial<LotCheck> = {}): LotCheck => ({
    ...first(0, 0, quantity > 0 ? sample(quantity) : []), result: "RECHECK", deviation_reason: REASON, ...rest,
  });
  const checkOf = (result: LotDecision["result"], quantity: number, rest: Partial<LotCheck> = {}): LotCheck => ({
    ...first(0, 0, quantity > 0 ? sample(quantity) : [], quantity > PLAN.ac ? "HOLD" : "ACCEPT"), result, deviation_reason: null, ...rest,
  });
  const decided = (good_qty: number, reject_qty: number, rest: Partial<LotCheck> = {}): LotCheck => ({ ...later(good_qty, reject_qty), deviation_reason: null, ...rest });
  /** The lot as both apps build it: the active checks, and the two values of the issues of a Cek ulang. */
  const lotAfter = (checks: LotCheck[], undecided_qty: number, plan: DecisionLot["plan"] = PLAN): DecisionLot =>
    ({ lot_qty: 1_000, undecided_qty, decisions: activeDecisions(checks), plan, ...recheckIssues(checks) });

  test("AC36: 5 issues, then a check with 0 that ends in Release, give GOOD 995 and REJECT 5", () => {
    const checks = [recheck(5), checkOf("RELEASED", 0)];
    expect(recheckIssues(checks)).toEqual({ carried_issue_qty: 5, waiting_issue_qty: 5 });
    expect(startDecisionQuantities(lotAfter(checks, 1_000))).toEqual({ good_qty: 995, reject_qty: 5 });
  });

  test("AC37: before Cek 2 the plan reads 995 units", () => {
    expect(quantityToCheck(lotAfter([recheck(5)], 1_000))).toBe(995);
    expect(quantityToCheck(lotOf(1_000))).toBe(1_000);
  });

  test("AC38: 5 issues, then a HOLD with 9, leave 986 to sort", () => {
    const lot = lotAfter([recheck(5), checkOf("HOLD", 9)], 1_000);
    expect(startDecisionQuantities(lot)).toEqual({ good_qty: 986, reject_qty: 14 });
    const result: QualityCheckEntry = { result: "RELEASED", total_reject_qty: 0, defects: [], checked_qty: 986 };
    expect(findQualityCheckIssues(result, lot)).toEqual([]);
    expect(findQualityCheckIssues({ ...result, checked_qty: 991 }, lot)).toEqual([{ path: ["checked_qty"], message: "Jumlah diperiksa harus 986" }]);
  });

  test("AC39: Cek lagi replaces the HOLD and each Cek ulang before it; its correction brings both back", () => {
    const held = [recheck(5), checkOf("HOLD", 9)];
    const again = checkOf("RELEASED", 2);
    expect(startDecisionQuantities(lotAfter([...held, again], 1_000))).toEqual({ good_qty: 998, reject_qty: 2 });
    expect(recheckIssues([...held, again])).toEqual({ carried_issue_qty: 0, waiting_issue_qty: 0 });
    expect(recheckIssues([...held, { ...again, reversed: true }])).toEqual({ carried_issue_qty: 5, waiting_issue_qty: 5 });
    // The Cek ulang after that HOLD counts, also when the check that replaced the HOLD is itself a Cek ulang.
    expect(recheckIssues([...held, recheck(3), checkOf("RELEASED", 0)])).toEqual({ carried_issue_qty: 3, waiting_issue_qty: 3 });
  });

  test("AC39: a Release after a HOLD without a new sample replaces nothing", () => {
    expect(recheckIssues([recheck(5), checkOf("HOLD", 9), checkOf("RELEASED", 0, { sample_defect_qty: null, uses_earlier_sample: true })]).carried_issue_qty).toBe(5);
  });

  test("AC40: a corrected Cek ulang does not count, and an earlier one still does", () => {
    expect(recheckIssues([recheck(5, { reversed: true })])).toEqual({ carried_issue_qty: 0, waiting_issue_qty: 0 });
    expect(recheckIssues([recheck(5), recheck(3)]).carried_issue_qty).toBe(8);
    expect(recheckIssues([recheck(5), recheck(3, { reversed: true })]).carried_issue_qty).toBe(5);
  });

  test("AC41: a Cek ulang without a reason is from before this change, so it does not count", () => {
    expect(recheckIssues([recheck(20, { deviation_reason: null })])).toEqual({ carried_issue_qty: 0, waiting_issue_qty: 0 });
  });

  test("AB12: 7, 6, and 5 issues, then a check with 0, give REJECT 18", () => {
    expect(startDecisionQuantities(lotAfter([recheck(7), recheck(6), recheck(5), checkOf("RELEASED", 0)], 1_000))).toEqual({ good_qty: 982, reject_qty: 18 });
  });

  test("the issues of a destructive test stay out; those of another special test count (special-test BR13)", () => {
    const tested = recheck(0, {
      defects: [...sample(1), { source: "SAMPLE", defect_qty: 2, special_test_position: 1 }, { source: "SAMPLE", defect_qty: 4, special_test_position: 2 }],
      special_tests: [{ position: 1, destructive: true }, { position: 2, destructive: false }],
    });
    expect(recheckIssues([tested]).carried_issue_qty).toBe(5);
  });

  test("a posted final decision takes the waiting issues, not the carried ones; its correction makes them wait again", () => {
    const checks = [recheck(5), checkOf("RELEASED", 0)];
    expect(recheckIssues([...checks, decided(995, 5)])).toEqual({ carried_issue_qty: 5, waiting_issue_qty: 0 });
    expect(recheckIssues([...checks, decided(995, 5, { reversed: true })])).toEqual({ carried_issue_qty: 5, waiting_issue_qty: 5 });
    // A loan of 10 comes back after that decision: its units are not rejected a second time, and all of them can be checked.
    const back = lotAfter([...checks, decided(985, 5)], 10);
    expect(startDecisionQuantities(back)).toEqual({ good_qty: 10, reject_qty: 0 });
    expect(quantityToCheck(back)).toBe(10);
  });

  test("the bounds leave the waiting issues out: the samples, and Total Issue of a lot without a plan", () => {
    expect(samplesAboveUndecided(lotAfter([recheck(5)], 85), [])).toBe(false);
    expect(samplesAboveUndecided(lotAfter([recheck(5)], 84), [])).toBe(true);
    const unplanned = lotAfter([recheck(5)], 10, null);
    expect(issuePaths(check("RELEASED", [5]), unplanned)).toEqual([]);
    expect(issuePaths(check("RELEASED", [6]), unplanned)).toEqual(["total_reject_qty"]);
  });

  test("AC48: a second check of all 995 units leaves nothing to sort, so Sortir 100% is not offered", () => {
    const lot = lotAfter([recheck(5)], 1_000);
    expect(offersFullSort(995, quantityToCheck(lot))).toBe(false);
    expect(offersFullSort(994, quantityToCheck(lot))).toBe(true);
  });

  test("AC43: a Cek ulang that leaves nothing to check is refused", () => {
    const nothingLeft = [{ path: ["result"], message: "Semua sisa lot sudah menjadi issue, jadi tidak ada yang bisa dicek ulang." }];
    const again = (quantity: number, special_tests?: QualityCheckEntry["special_tests"]): QualityCheckEntry => ({ ...check("RECHECK", [quantity], REASON), special_tests });
    const rest = lotOf(10, [], null);
    expect(findRecheckIssues(again(10), rest)).toEqual(nothingLeft);
    expect(findRecheckIssues(again(9), rest)).toEqual([]);
    const second = lotAfter([recheck(5)], 10, null);
    expect(findRecheckIssues(again(5), second)).toEqual(nothingLeft);
    expect(findRecheckIssues(again(4), second)).toEqual([]);
    // The issues of a special test count, and a destructive test takes its whole sample out of the lot.
    const small = lotOf(10, [], { sample_size: 5, ac: 9 });
    const plan = { sample_size: 5, ac: 9 };
    expect(findRecheckIssues(again(5, [{ total_issue_qty: 5, plan }]), small)).toEqual(nothingLeft);
    expect(findRecheckIssues(again(5, [{ total_issue_qty: 0, plan, destructive: true }]), small)).toEqual(nothingLeft);
    expect(findRecheckIssues(again(4, [{ total_issue_qty: 0, plan, destructive: true }]), small)).toEqual([]);
  });
});
