import { describe, expect, test } from "bun:test";
import { correctionValuesEqual, readCurrentCorrectionValue, resolveCorrectionOutcome, toCorrectionDay, type CorrectionRowsSnapshot, type CorrectionTarget } from "./correction-outcome.js";

const rows: CorrectionRowsSnapshot = {
  items: [{ po_item_slug: "poi-a", ordered_qty: 80, unit_price: 2.3 }],
  payment_terms: [{ percent_of_total: 30, due_date: "2026-11-10" }, { percent_of_total: 70, due_date: "2026-12-10" }],
  charges: [{ charge_type: "FIXED", percent_value: null, fixed_amount: 90 }, { charge_type: "PERCENT", percent_value: 2, fixed_amount: null }],
};

describe("resolveCorrectionOutcome", () => {
  test("APPLIED when current equals suggestion (2-dp tolerant)", () => {
    expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", po_item_slug: "poi-a", field: "ordered_qty" }, previous_value: 100, suggested_value: 80.001 }, rows))
      .toEqual({ outcome: "APPLIED", outcome_value: 80 });
  });
  test("UNCHANGED when current equals the snapshot", () => {
    expect(resolveCorrectionOutcome({ target: { scope: "PAYMENT_TERM", sort_order: 0, field: "percent_of_total" }, previous_value: 30, suggested_value: 50 }, rows).outcome).toBe("UNCHANGED");
  });
  test("CHANGED when current differs from both", () => {
    expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", po_item_slug: "poi-a", field: "unit_price" }, previous_value: 2.5, suggested_value: 2.2 }, rows))
      .toEqual({ outcome: "CHANGED", outcome_value: 2.3 });
  });
  test("REMOVED when the anchor disappeared", () => {
    expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", po_item_slug: "poi-gone", field: "ordered_qty" }, previous_value: 1, suggested_value: 2 }, rows))
      .toEqual({ outcome: "REMOVED", outcome_value: null });
    expect(resolveCorrectionOutcome({ target: { scope: "CHARGE", sort_order: 5, field: "fixed_amount" }, previous_value: 1, suggested_value: 2 }, rows).outcome).toBe("REMOVED");
  });
  test("charge type flipped → CHANGED with null value", () => {
    expect(resolveCorrectionOutcome({ target: { scope: "CHARGE", sort_order: 1, field: "fixed_amount" }, previous_value: 120, suggested_value: 90 }, rows))
      .toEqual({ outcome: "CHANGED", outcome_value: null });
  });
  test("due dates compare by day", () => {
    expect(resolveCorrectionOutcome({ target: { scope: "PAYMENT_TERM", sort_order: 1, field: "due_date" }, previous_value: "2026-11-01", suggested_value: "2026-12-10" }, rows).outcome).toBe("APPLIED");
  });
});

describe("helpers", () => {
  test("correctionValuesEqual: unit_price at 4 dp, other numbers at 2 dp, dates by day", () => {
    expect(correctionValuesEqual("unit_price", 2.30004, 2.3)).toBe(true);
    expect(correctionValuesEqual("unit_price", 2.3045, 2.3)).toBe(false);
    expect(correctionValuesEqual("ordered_qty", 2.304, 2.3)).toBe(true);
    expect(correctionValuesEqual("unit_price", 2.31, 2.3)).toBe(false);
    expect(correctionValuesEqual("due_date", "2026-12-10", "2026-12-10")).toBe(true);
  });
  test("toCorrectionDay normalizes Date and ISO strings", () => {
    expect(toCorrectionDay(new Date("2026-12-10T00:00:00.000Z"))).toBe("2026-12-10");
    expect(toCorrectionDay("2026-12-10T05:00:00.000Z")).toBe("2026-12-10");
  });
  test("readCurrentCorrectionValue reports not_applicable for the other charge type", () => {
    expect(readCurrentCorrectionValue({ scope: "CHARGE", sort_order: 0, field: "percent_value" }, rows)).toEqual({ kind: "not_applicable" });
  });
});

test("a 4-decimal current unit price is kept in the outcome value", () => {
  const rows = { items: [{ po_item_slug: "poi-a", ordered_qty: 10, unit_price: 0.0035 }], payment_terms: [], charges: [] };
  expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", po_item_slug: "poi-a", field: "unit_price" }, previous_value: 0.0040, suggested_value: 0.0035 }, rows))
    .toEqual({ outcome: "APPLIED", outcome_value: 0.0035 });
});

// S4-1 BR21 (ARC decision Q2): an item line is found by its PO line slug; two lines of one item stay apart (BR7).
describe("S4-1: PO_ITEM target by po_item_slug", () => {
  const itemRows: CorrectionRowsSnapshot = {
    items: [
      { po_item_slug: "poi-roll", ordered_qty: 3, unit_price: 100_000 },
      { po_item_slug: "poi-pcs", ordered_qty: 500, unit_price: 240 },
    ],
    payment_terms: [],
    charges: [],
  };

  test("reads the line with the same po_item_slug", () => {
    expect(readCurrentCorrectionValue({ scope: "PO_ITEM", po_item_slug: "poi-pcs", field: "ordered_qty" }, itemRows))
      .toEqual({ kind: "value", value: 500 });
    expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", po_item_slug: "poi-roll", field: "ordered_qty" }, previous_value: 2, suggested_value: 3 }, itemRows))
      .toEqual({ outcome: "APPLIED", outcome_value: 3 });
  });

  test("a removed item line gives REMOVED", () => {
    expect(resolveCorrectionOutcome({ target: { scope: "PO_ITEM", po_item_slug: "poi-gone", field: "unit_price" }, previous_value: 1, suggested_value: 2 }, itemRows))
      .toEqual({ outcome: "REMOVED", outcome_value: null });
  });

  test("T33: a target or a row with rm_slug is no longer a type of the contract (BR21)", () => {
    // @ts-expect-error rm_slug is removed from the PO_ITEM target.
    const target: CorrectionTarget = { scope: "PO_ITEM", rm_slug: "poi-pcs", field: "ordered_qty" };
    expect(readCurrentCorrectionValue(target, itemRows)).toEqual({ kind: "removed" });
  });
});
