import { describe, expect, test } from "vitest";
import { buildDecisionItems, decisionGoodAfterReject, holdAfterDecision, updateDecisionReject } from "@/features/qc/incoming/incoming-decision-forms";

describe("buildDecisionItems", () => {
  const base = { expected_lot_version: 1, reason: "", notes: "" };

  test("T24.1 sends each confirmed key for lots with a GOOD or REJECT quantity; an empty field counts as zero", () => {
    const result = buildDecisionItems([
      { ...base, sampling_plan_key: "a".repeat(64), lot_slug: "lot-1", include: true, good_touched: false, good_qty: 80, reject_qty: null },
      { ...base, lot_slug: "lot-2", include: false, good_touched: false, good_qty: null, reject_qty: null },
      { ...base, sampling_plan_key: "c".repeat(64), lot_slug: "lot-3", include: true, good_touched: false, good_qty: null, reject_qty: 10, reason: " Kemasan bocor ", notes: " foto " },
    ]);
    expect(result.items).toEqual([
      { sampling_plan_key: "a".repeat(64), lot_slug: "lot-1", expected_lot_version: 1, good_qty: 80, reject_qty: 0 },
      { sampling_plan_key: "c".repeat(64), lot_slug: "lot-3", expected_lot_version: 1, good_qty: 0, reject_qty: 10, reason: "Kemasan bocor", notes: "foto" },
    ]);
    expect(result.wireRows).toEqual([0, 2]);
  });
});

describe("buildDecisionItems version choice", () => {
  const row = (lot_slug: string) => ({ lot_slug, expected_lot_version: 1, include: true, good_touched: false, good_qty: 80, reject_qty: 0, reason: "", notes: "" });
  test("T18 BR12 BR13 sends each row's chosen version, trimmed reason, and plan key; a blank reason stays out", () => {
    const kritis = "d".repeat(64);
    const result = buildDecisionItems([row("lot-1"), row("lot-2"), row("lot-3")], ({ lot_slug }) => {
      if (lot_slug === "lot-1") return { sampling_plan_key: kritis, sampling_standard_slug: "kritis", sampling_reason: "  Botol kaca  " };
      if (lot_slug === "lot-2") return { sampling_plan_key: "e".repeat(64) };
      return { sampling_plan_key: kritis, sampling_standard_slug: "kritis", sampling_reason: "   " };
    });
    expect(result.items).toEqual([
      { lot_slug: "lot-1", expected_lot_version: 1, good_qty: 80, reject_qty: 0, sampling_plan_key: kritis, sampling_standard_slug: "kritis", sampling_reason: "Botol kaca" },
      { lot_slug: "lot-2", expected_lot_version: 1, good_qty: 80, reject_qty: 0, sampling_plan_key: "e".repeat(64) },
      { lot_slug: "lot-3", expected_lot_version: 1, good_qty: 80, reject_qty: 0, sampling_plan_key: kritis, sampling_standard_slug: "kritis" },
    ]);
  });
});

describe("decision form rows", () => {
  test("sends only included lots and follows max(HOLD − REJECT, 0) until GOOD is typed", () => {
    expect(decisionGoodAfterReject(10, 3)).toBe(7);
    expect(decisionGoodAfterReject(2, 5)).toBe(0);
    expect(decisionGoodAfterReject(98, -5)).toBe(98);
    const untouched = { lot_slug: "on", expected_lot_version: 1, include: true, good_touched: false, good_qty: 10, reject_qty: 0, reason: "", notes: "" };
    expect(updateDecisionReject(untouched, 10, 3).good_qty).toBe(7);
    expect(updateDecisionReject({ ...untouched, good_touched: true, good_qty: 4 }, 10, 3).good_qty).toBe(4);
    const result = buildDecisionItems([
      { lot_slug: "on", expected_lot_version: 1, include: true, good_touched: false, good_qty: 7, reject_qty: 3, reason: "", notes: "" },
      { lot_slug: "off", expected_lot_version: 1, include: false, good_touched: false, good_qty: 5, reject_qty: 0, reason: "", notes: "" },
    ]);
    expect(result.items).toEqual([{ lot_slug: "on", expected_lot_version: 1, good_qty: 7, reject_qty: 3 }]);
  });
});

describe("buildDecisionItems reason", () => {
  test("sends the reject reason only with a REJECT quantity", () => {
    const result = buildDecisionItems([
      { lot_slug: "lot-1", expected_lot_version: 1, include: true, good_touched: true, good_qty: 50, reject_qty: 0, reason: "Kemasan bocor", notes: "" },
    ]);
    expect(result.items).toEqual([{ lot_slug: "lot-1", expected_lot_version: 1, good_qty: 50, reject_qty: 0 }]);
  });
});

describe("holdAfterDecision", () => {
  test("returns the HOLD balance left after the decision, rounded to two decimals", () => {
    expect(holdAfterDecision(100, 80, 10)).toBe(10);
    expect(holdAfterDecision(0.3, 0.1, 0.1)).toBe(0.1);
    expect(holdAfterDecision(5, null, null)).toBe(5);
    expect(holdAfterDecision(5, 6, 0)).toBe(-1);
  });
});
