import { describe, expect, test } from "bun:test";
import type { DecisionLot, LotDecision } from "./decision-calculation.js";
import { isLotBatchOpen, lotSteps, openFullInspection, openRechecks, rechecksLeft, summarizeFinalDecision } from "./final-decision-calculation.js";

// The numbers are the examples of docs/modules/qc/final-decision/README.md (AC2–AC24), computed by hand.
const PLAN = { sample_size: 80, ac: 7 };
const check = (result: LotDecision["result"], sampleDefects: number, rest: Partial<LotDecision> = {}): LotDecision => ({
  result, good_qty: 0, reject_qty: 0, sample_defect_qty: sampleDefects, uses_earlier_sample: false, recommendation: sampleDefects > 7 ? "HOLD" : "ACCEPT",
  defects: sampleDefects > 0 ? [{ source: "SAMPLE", defect_qty: sampleDefects }] : [], ...rest,
});
const lotOf = (lot_qty: number, decisions: LotDecision[]): DecisionLot => ({ lot_qty, undecided_qty: lot_qty, decisions, plan: PLAN });

describe("summarizeFinalDecision (BR3, BR15–BR18)", () => {
  test("the example of BR17: 1.000 received, rejects 10 and 5, samples 15", () => {
    expect(summarizeFinalDecision({ received_qty: 1_000, lot: lotOf(990, [check("RELEASED", 5)]), samples: [5, 10] })).toEqual({
      good_qty: 985, reject_quantity_qty: 10, reject_quality_qty: 5, sample_qty: 15, total_good_qty: 970, total_reject_qty: 30,
    });
  });

  test("AC15, AC16: 998 counted, 3 rejects, samples 5, 10, and 2", () => {
    const summary = summarizeFinalDecision({ received_qty: 1_000, lot: lotOf(998, [check("RELEASED", 3)]), samples: [5, 10, 2] });
    expect(summary).toEqual({ good_qty: 995, reject_quantity_qty: 2, reject_quality_qty: 3, sample_qty: 17, total_good_qty: 978, total_reject_qty: 22 });
    expect(summary.total_good_qty + summary.total_reject_qty).toBe(1_000);
  });

  test("AC12: the sorted defects of a Release after a Hold add to the sample defects", () => {
    const sorted = check("RELEASED", 0, { sample_defect_qty: null, uses_earlier_sample: true, recommendation: null, defects: [{ source: "SORTING", defect_qty: 91 }] });
    expect(summarizeFinalDecision({ received_qty: 1_000, lot: lotOf(1_000, [check("HOLD", 9), sorted]), samples: [] })).toMatchObject({ good_qty: 900, reject_quality_qty: 100 });
  });

  test("AC24: a surplus has no Reject kuantitas", () => {
    expect(summarizeFinalDecision({ received_qty: 1_000, lot: lotOf(1_010, [check("RELEASED", 3)]), samples: [] }))
      .toEqual({ good_qty: 1_007, reject_quantity_qty: 0, reject_quality_qty: 3, sample_qty: 0, total_good_qty: 1_007, total_reject_qty: 3 });
  });

  test("exact decimals (D07), and samples above Good give a negative Total Good that the caller refuses", () => {
    expect(summarizeFinalDecision({ received_qty: 10.3, lot: lotOf(10.1, [check("RELEASED", 0.1)]), samples: [0.1, 0.2] }))
      .toEqual({ good_qty: 10, reject_quantity_qty: 0.2, reject_quality_qty: 0.1, sample_qty: 0.3, total_good_qty: 9.7, total_reject_qty: 0.6 });
    expect(summarizeFinalDecision({ received_qty: 10, lot: lotOf(10, [check("RELEASED", 0)]), samples: [11] }).total_good_qty).toBe(-1);
  });

  test("the rest of a lot from before this release decides only its rest", () => {
    const old: LotDecision = { result: "DECIDED", good_qty: 500, reject_qty: 10, sample_defect_qty: null, uses_earlier_sample: false, recommendation: null, defects: [] };
    const lot = { ...lotOf(1_000, [old, check("RELEASED", 3)]), undecided_qty: 490 };
    expect(summarizeFinalDecision({ received_qty: 1_000, lot, samples: [] })).toMatchObject({ good_qty: 487, reject_quality_qty: 3 });
  });
});

// special-test AC30, AC31 (BR13, BR17, BR22): L1 of 1.000 PCS received and counted 1.000; a special test of 13 pcs.
describe("summarizeFinalDecision with special tests (special-test BR13, BR17, BR22)", () => {
  const line = (defect_qty: number, special_test_position?: number) => ({ source: "SAMPLE" as const, defect_qty, special_test_position });
  const released = (destructive: boolean): LotDecision =>
    check("RELEASED", 3, { defects: [line(3), line(destructive ? 1 : 2, 1)], special_tests: [{ position: 1, destructive }] });

  test("AC30: visual baris issue 3 and a non-destructive test with baris issue 2 give Issue Kualitas 5", () => {
    expect(summarizeFinalDecision({ received_qty: 1_000, lot: lotOf(1_000, [released(false)]), samples: [] })).toEqual({
      good_qty: 995, reject_quantity_qty: 0, reject_quality_qty: 5, sample_qty: 0, total_good_qty: 995, total_reject_qty: 5,
    });
  });

  test("AC31: a destructive test with baris issue 1 gives Issue Kualitas 3, Issue Kuantitas 0, Good 984, and no sample line", () => {
    // 1.000 − 13 destroyed = 987 undecided; Good = 987 − 3. The count compares 1.000 received with 1.000 accepted.
    const lot: DecisionLot = { ...lotOf(1_000, [released(true)]), undecided_qty: 987, special_sample_qty: 13 };

    expect(summarizeFinalDecision({ received_qty: 1_000, lot, samples: [] })).toEqual({
      good_qty: 984, reject_quantity_qty: 0, reject_quality_qty: 3, sample_qty: 0, total_good_qty: 984, total_reject_qty: 3,
    });
  });
});

describe("lotSteps (data.md, BR28)", () => {
  const counts = (...outcomes: Array<"RECHECK" | "HOLD" | "RELEASED">) => outcomes.map((outcome) => ({ outcome, reversed: false }));
  const decisions = (...results: LotDecision["result"][]) => results.map((result) => ({ result, reversed: false }));
  const open = { counted_at: null, hold_qty: 1_000, counts: [], decisions: [] };
  const counted = { counted_at: new Date(), hold_qty: 998, counts: counts("RELEASED") };

  test("the quantity check", () => {
    expect(lotSteps(open)).toEqual({ count: "OPEN", quality: "OPEN", final: "WAITING" });
    expect(lotSteps({ ...open, counts: counts("RECHECK", "RECHECK") }).count).toBe("OPEN");
    expect(lotSteps({ ...open, counts: counts("RECHECK", "HOLD") }).count).toBe("HOLD");
    expect(lotSteps({ ...open, counts: [{ outcome: "HOLD", reversed: true }] }).count).toBe("OPEN");
  });

  test("the quality check and the final decision", () => {
    expect(lotSteps({ ...counted, decisions: [] })).toEqual({ count: "DONE", quality: "OPEN", final: "WAITING" });
    expect(lotSteps({ ...counted, decisions: decisions("RECHECK") }).quality).toBe("OPEN");
    expect(lotSteps({ ...counted, decisions: decisions("RECHECK", "HOLD") })).toEqual({ count: "DONE", quality: "HOLD", final: "WAITING" });
    expect(lotSteps({ ...counted, decisions: decisions("HOLD", "RELEASED") })).toEqual({ count: "DONE", quality: "DONE", final: "READY" });
    expect(lotSteps({ ...counted, hold_qty: 0, decisions: decisions("RELEASED", "DECIDED") }).final).toBe("DONE");
    // A correction of the final decision opens it again.
    expect(lotSteps({ ...counted, decisions: [...decisions("RELEASED"), { result: "DECIDED", reversed: true }] }).final).toBe("READY");
    // The undecided rest of a decision from before this release starts with a quality check.
    expect(lotSteps({ ...counted, hold_qty: 400, decisions: decisions("DECIDED") }).quality).toBe("OPEN");
  });

  test("AC38 the quality check can end first; the final decision waits for the count", () => {
    expect(lotSteps({ ...open, decisions: decisions("RELEASED") })).toEqual({ count: "OPEN", quality: "DONE", final: "WAITING" });
    expect(lotSteps({ ...open, counts: counts("HOLD"), decisions: decisions("HOLD") })).toEqual({ count: "HOLD", quality: "HOLD", final: "WAITING" });
  });
});

describe("isLotBatchOpen (data.md I15, BR44)", () => {
  test("a lot with an undecided quantity is open, down to 0.01", () => {
    expect(isLotBatchOpen({ hold_qty: 1_000 })).toBe(true);
    expect(isLotBatchOpen({ hold_qty: 0.01 })).toBe(true);
  });

  test("a lot without an undecided quantity is closed", () => {
    expect(isLotBatchOpen({ hold_qty: 0 })).toBe(false);
  });

  test("a lot after a receipt correction is closed: the correction sets accepted and hold to 0", () => {
    const corrected = { counted_at: null, accepted_qty: 0, hold_qty: 0, counts: [], decisions: [] };
    expect(isLotBatchOpen(corrected)).toBe(false);
  });

  test("an older lot with a part decision and an undecided rest stays open (BR13)", () => {
    const partlyDecided = { counted_at: new Date(), hold_qty: 400, counts: [], decisions: [{ result: "DECIDED" as const, reversed: false }] };
    expect(isLotBatchOpen(partlyDecided)).toBe(true);
    expect(lotSteps(partlyDecided).final).not.toBe("DONE");
  });
});

describe("openFullInspection: the order that waits for a result (full-inspection BR5, BR17)", () => {
  const order = { at_check: true };
  const decision = (result: "HOLD" | "RECHECK" | "RELEASED" | "DECIDED", full_inspection: typeof order | null = null, reversed = false) => ({ result, full_inspection, reversed });
  const count = (outcome: "HOLD" | "RECHECK" | "RELEASED", full_inspection: typeof order | null = null, reversed = false) => ({ outcome, full_inspection, reversed });

  test("a HOLD with an order waits; a plain HOLD, a Cek ulang, and no check do not", () => {
    expect(openFullInspection([decision("RECHECK"), decision("HOLD", order)])).toBe(order);
    expect(openFullInspection([count("HOLD", order)])).toBe(order);
    expect(openFullInspection([decision("HOLD")])).toBeNull();
    // An answer stored before this change has no field.
    expect(openFullInspection([{ result: "HOLD", reversed: false }])).toBeNull();
    expect(openFullInspection([decision("RECHECK")])).toBeNull();
    expect(openFullInspection([])).toBeNull();
  });

  test("a result closes it, and its correction opens it again (AC27)", () => {
    expect(openFullInspection([decision("HOLD", order), decision("RELEASED")])).toBeNull();
    expect(openFullInspection([decision("HOLD", order), decision("RELEASED", null, true)])).toBe(order);
    expect(openFullInspection([count("HOLD", order), count("RELEASED")])).toBeNull();
    expect(openFullInspection([count("HOLD", order), count("RELEASED", null, true), count("RELEASED")])).toBeNull();
  });

  test("AC33: after the correction of the newer HOLD, the lot is on the plain HOLD again", () => {
    expect(openFullInspection([decision("HOLD"), decision("HOLD", order, true)])).toBeNull();
  });
});
