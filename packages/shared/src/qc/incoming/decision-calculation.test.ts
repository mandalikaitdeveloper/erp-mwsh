import { describe, expect, test } from "bun:test";
import {
  findDecisionIssues, hasOpenHold, isHoldRequired, lotQualityStatus, needsDeviationReason, recommendDecision, rejectLimit, startDecisionQuantities,
  sumDefects, summarizeLotDecisions, type DecisionDefectInput, type DecisionLot, type LotDecision,
} from "./decision-calculation.js";

// Golden cases D1–D17 of docs/plans/2026-12-16-qc-lot-quality-release.md. The user approved the values (T13, ADR 0019).
// Ac 7 / Re 8.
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
const decided = (good_qty: number, reject_qty: number, defects: DecisionDefectInput[] = [], rest: { no_defects?: boolean; deviation_reason?: string } = {}) =>
  ({ result: "DECIDED" as const, good_qty, reject_qty, defects, ...rest });
const paths = (entry: Parameters<typeof findDecisionIssues>[0], lot: DecisionLot): string[] => findDecisionIssues(entry, lot).map((issue) => issue.path.join("."));

describe("Jumlah cacat and the recommendation (BR36, BR37)", () => {
  test("D1, D2: the limits Ac and Re", () => {
    expect(sumDefects(sample(4, 3), "SAMPLE")).toBe(7);
    expect(recommendDecision(7, PLAN)).toBe("ACCEPT");
    expect(sumDefects(sample(4, 4), "SAMPLE")).toBe(8);
    expect(recommendDecision(8, PLAN)).toBe("HOLD");
  });

  test("the cacat sortir do not change Jumlah cacat or the recommendation (BR47)", () => {
    expect(sumDefects([...sample(9), ...sorting(51)], "SAMPLE")).toBe(9);
    expect(sumDefects([...sample(9), ...sorting(51)])).toBe(60);
  });

  test("a lot without a sampling plan has no recommendation (BR42)", () => {
    expect(recommendDecision(5, null)).toBeNull();
  });
});

describe("start values (BR38)", () => {
  test("D3: 3 cacat sampel", () => {
    expect(startDecisionQuantities(lotOf(1_000), sample(2, 1))).toEqual({ good_qty: 997, reject_qty: 3 });
    expect(paths(decided(997, 3, sample(2, 1)), lotOf(1_000))).toEqual([]);
  });

  test("D4: the tick", () => {
    expect(startDecisionQuantities(lotOf(1_000), [])).toEqual({ good_qty: 1_000, reject_qty: 0 });
    expect(paths(decided(1_000, 0, [], { no_defects: true }), lotOf(1_000))).toEqual([]);
  });

  test("D6: the rest after a part starts as GOOD, and it needs no typed reason", () => {
    const lot = lotOf(1_000, [first(597, 3, sample(3))]);
    expect(startDecisionQuantities(lot, [])).toEqual({ good_qty: 400, reject_qty: 0 });
    expect(paths(decided(400, 0), lot)).toEqual([]);
  });

  test("D8: sorted after a HOLD", () => {
    expect(startDecisionQuantities(HELD, sorting(51))).toEqual({ good_qty: 940, reject_qty: 60 });
  });

  test("D12, D13: a KG lot without a plan, with exact decimals", () => {
    expect(startDecisionQuantities(lotOf(100, [], null), sample(5))).toEqual({ good_qty: 95, reject_qty: 5 });
    expect(sumDefects(sample(0.1, 0.2))).toBe(0.3);
    expect(startDecisionQuantities(lotOf(100.1, [], null), sample(0.1, 0.2))).toEqual({ good_qty: 99.8, reject_qty: 0.3 });
  });

  test("D14: a large lot", () => {
    const lot = lotOf(600_000, [], { sample_size: 315, ac: 21 });
    expect(recommendDecision(21, lot.plan)).toBe("ACCEPT");
    expect(startDecisionQuantities(lot, sample(21))).toEqual({ good_qty: 599_979, reject_qty: 21 });
    expect(recommendDecision(22, lot.plan)).toBe("HOLD");
  });

  test("REJECT never starts above the undecided quantity, or below 0", () => {
    expect(startDecisionQuantities(lotOf(10, [], null), sample(15))).toEqual({ good_qty: 0, reject_qty: 10 });
    // The whole HOLD of 9 cacat is rejected except 10, so the lines are covered already.
    expect(startDecisionQuantities(lotOf(1_000, [hold(first(0, 0, sample(9), "HOLD")), later(0, 990)]), [])).toEqual({ good_qty: 10, reject_qty: 0 });
  });

  test("A15: a partial decision from before the release counts its REJECT as covered", () => {
    const lot = lotOf(1_000, [legacy(500, 10)], { sample_size: 50, ac: 3 });
    expect(startDecisionQuantities(lot, sample(3))).toEqual({ good_qty: 487, reject_qty: 3 });
    expect(rejectLimit(lot, sample(3))).toBe(13);
    // It is still the first decision of the new flow: the cacat sampel are necessary.
    expect(paths(decided(490, 0), lot)).toEqual(["defects"]);
    expect(paths(decided(487, 3, sample(3)), lot)).toEqual([]);
    // QC checks all of it when n unit is not below the undecided quantity.
    const small = { ...lotOf(1_000, [legacy(970, 0)]), plan: { sample_size: 30, ac: 7 } };
    expect(paths(decided(0, 30, sample(30)), small)).toEqual(["deviation_reason"]);
    expect(paths(decided(0, 30, sample(31), { deviation_reason: "x" }), small)).toEqual(["defects"]);
  });
});

describe("REJECT limit (BR47)", () => {
  test("D8, D9: above the cacat sampel, REJECT needs cacat sortir", () => {
    expect(rejectLimit(HELD, [])).toBe(9);
    expect(paths(decided(940, 60, [], { deviation_reason: "Sudah disortir" }), HELD)).toEqual(["reject_qty"]);
    expect(rejectLimit(HELD, sorting(51))).toBe(60);
    expect(paths(decided(940, 60, sorting(51), { deviation_reason: "Sudah disortir" }), HELD)).toEqual([]);
  });

  test("D10, D17: the whole lot is rejected, also in two saves", () => {
    expect(paths(decided(0, 1_000), HELD)).toEqual([]);
    expect(paths(decided(0, 9), HELD)).toEqual([]);
    expect(paths(decided(0, 991), lotOf(1_000, [...HELD.decisions, later(0, 9)]))).toEqual([]);
  });

  test("D11: a GOOD part takes the exception away", () => {
    const lot = lotOf(1_000, [first(600, 0), hold(later(0, 0))]);
    expect(paths(decided(0, 400), lot)).toEqual(["reject_qty"]);
    expect(paths(decided(0, 400, sorting(400)), lot)).toEqual([]);
  });

  test("the limit counts the REJECT of earlier decisions, with exact decimals", () => {
    const lot = lotOf(10, [first(1, 0.1, sample(0.1), null)], null);
    expect(paths(decided(8.7, 0.2, sorting(0.2)), lot)).toEqual([]);
    expect(paths(decided(8.6, 0.3, sorting(0.2)), lot)).toEqual(["reject_qty"]);
  });
});

describe("typed reason (BR40, BR49)", () => {
  test("D5: GOOD above the lot without its baris cacat", () => {
    expect(paths(decided(1_000, 0, sample(3)), lotOf(1_000))).toEqual(["deviation_reason"]);
    expect(paths(decided(1_000, 0, sample(3), { deviation_reason: "Cacat diperbaiki" }), lotOf(1_000))).toEqual([]);
  });

  test("D7, D17: after the recommendation HOLD each GOOD needs it, and the rejection of the lot does not", () => {
    expect(paths(decided(991, 9), HELD)).toEqual(["deviation_reason"]);
    expect(needsDeviationReason({ result: "DECIDED", good_qty: 0, reject_qty: 1_000, defects: [] }, HELD)).toBe(false);
  });

  test("the rejection of the whole lot is against Terima", () => {
    expect(paths(decided(0, 1_000, sample(3)), lotOf(1_000))).toEqual(["deviation_reason"]);
  });

  test("the total GOOD of the lot counts, not the GOOD of one decision", () => {
    // 3 cacat stay undecided with the rest, so GOOD 1.000 in two saves is against Terima.
    expect(paths(decided(400, 0), lotOf(1_000, [first(600, 0, sample(3))]))).toEqual(["deviation_reason"]);
  });

  test("without a plan only a HOLD needs it (AC59)", () => {
    const lot = lotOf(100, [], null);
    expect(paths(decided(100, 0, sample(5)), lot)).toEqual([]);
    expect(paths({ result: "HOLD", defects: sample(5) }, lot)).toEqual(["deviation_reason"]);
    expect(paths({ result: "HOLD", defects: sample(5), deviation_reason: "Tunggu hasil lab" }, lot)).toEqual([]);
  });

  test("a HOLD with the recommendation HOLD needs none; a HOLD below Re, or of the rest, does", () => {
    expect(paths({ result: "HOLD", defects: sample(9) }, lotOf(1_000))).toEqual([]);
    expect(paths({ result: "HOLD", defects: sample(3) }, lotOf(1_000))).toEqual(["deviation_reason"]);
    // The stored recommendation belongs to the first decision (I5, I12), so QC types why the rest waits again.
    expect(paths({ result: "HOLD" }, lotOf(1_000, [...HELD.decisions, later(0, 9)]))).toEqual(["deviation_reason"]);
  });
});

describe("first and later decision (BR36, BR39, BR44, BR45)", () => {
  test("at or above Re the first decision can only be a HOLD", () => {
    expect(isHoldRequired(lotOf(1_000), sample(8))).toBe(true);
    expect(isHoldRequired(lotOf(1_000), sample(7))).toBe(false);
    expect(isHoldRequired(lotOf(1_000), sorting(8))).toBe(false);
    expect(isHoldRequired(HELD, [])).toBe(false);
    expect(isHoldRequired(lotOf(100, [], null), sample(50))).toBe(false);
  });

  test("the first decision needs cacat sampel or the tick; cacat sortir alone are not enough", () => {
    expect(paths(decided(1_000, 0), lotOf(1_000))).toEqual(["defects"]);
    expect(paths(decided(995, 5, sorting(5)), lotOf(1_000))).toEqual(["defects"]);
  });

  test("a later decision has no tick and no cacat sampel", () => {
    expect(paths(decided(0, 1_000, [], { no_defects: true }), HELD)).toEqual(["no_defects"]);
    expect(paths(decided(0, 1_000, [...sorting(1), ...sample(1)]), HELD)).toEqual(["defects.1.source"]);
  });

  test("with a plan the numbers are whole and at most n unit", () => {
    expect(paths(decided(998.5, 1.5, sample(1.5)), lotOf(1_000))).toEqual(["defects.0.defect_qty"]);
    expect(paths({ result: "HOLD", defects: sample(40, 40) }, lotOf(1_000))).toEqual([]);
    expect(paths({ result: "HOLD", defects: sample(40, 41) }, lotOf(1_000))).toEqual(["defects"]);
    expect(paths(decided(98.5, 1.5, sample(1.5)), lotOf(100, [], null))).toEqual([]);
  });

  test("the first decision is open again after its correction", () => {
    // The caller passes the active decisions only, so a corrected first decision is not in the list.
    expect(paths(decided(400, 0), lotOf(1_000, [later(600, 0)]))).toEqual(["defects"]);
  });
});

describe("open HOLD and quality status (BR50, BR53, lot-release BR6)", () => {
  const status = (lot_qty: number, decisions: readonly LotDecision[]) => lotQualityStatus(lot_qty, decisions);

  test("D15: a sorted lot is RELEASE, a rejected lot is REJECT", () => {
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
