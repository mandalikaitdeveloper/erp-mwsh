import { describe, expect, test } from "bun:test";
import type { DecisionLot, LotDecision } from "./decision-calculation.js";
import { lotStage, openRechecks, rechecksLeft, summarizeFinalDecision } from "./final-decision-calculation.js";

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

describe("lotStage (data.md)", () => {
  const counts = (...outcomes: Array<"RECHECK" | "HOLD" | "RELEASED">) => outcomes.map((outcome) => ({ outcome, reversed: false }));
  const decisions = (...results: LotDecision["result"][]) => results.map((result) => ({ result, reversed: false }));
  const open = { counted_at: null, hold_qty: 1_000, decisions: [] };
  const counted = { counted_at: new Date(), hold_qty: 998, counts: counts("RELEASED") };

  test("the quantity check", () => {
    expect(lotStage({ ...open, counts: [] })).toBe("COUNT");
    expect(lotStage({ ...open, counts: counts("RECHECK", "RECHECK") })).toBe("COUNT");
    expect(lotStage({ ...open, counts: counts("RECHECK", "HOLD") })).toBe("COUNT_HOLD");
    expect(lotStage({ ...open, counts: [{ outcome: "HOLD", reversed: true }] })).toBe("COUNT");
  });

  test("the quality check and the final decision", () => {
    expect(lotStage({ ...counted, decisions: [] })).toBe("QUALITY");
    expect(lotStage({ ...counted, decisions: decisions("RECHECK") })).toBe("QUALITY");
    expect(lotStage({ ...counted, decisions: decisions("RECHECK", "HOLD") })).toBe("QUALITY_HOLD");
    expect(lotStage({ ...counted, decisions: decisions("HOLD", "RELEASED") })).toBe("FINAL");
    expect(lotStage({ ...counted, hold_qty: 0, decisions: decisions("RELEASED", "DECIDED") })).toBe("DONE");
    // A correction of the final decision opens it again.
    expect(lotStage({ ...counted, decisions: [...decisions("RELEASED"), { result: "DECIDED", reversed: true }] })).toBe("FINAL");
    // The undecided rest of a decision from before this release starts with a quality check.
    expect(lotStage({ ...counted, hold_qty: 400, decisions: decisions("DECIDED") })).toBe("QUALITY");
  });

  test("at most 3 Cek ulang; a corrected one does not count (BR5, I5)", () => {
    expect(rechecksLeft([])).toBe(3);
    expect(openRechecks(counts("RECHECK", "HOLD", "RECHECK").map((row) => ({ result: row.outcome, reversed: row.reversed })))).toBe(2);
    expect(rechecksLeft([{ result: "RECHECK", reversed: false }, { result: "RECHECK", reversed: true }])).toBe(2);
    expect(rechecksLeft(Array.from({ length: 4 }, () => ({ result: "RECHECK" as const, reversed: false })))).toBe(0);
  });
});
