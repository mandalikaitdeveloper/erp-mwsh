import { describe, expect, test } from "bun:test";
import {
  calculatePlanning,
  resolvePlanningGroup,
} from "../../../modules/application/forecast/rm/internal/rm-planning.utils.js";
import { applyRmPlanning } from "../../../modules/application/forecast/rm/internal/rm-planning.read.shared.js";

// Removed in S3b-1 T10 (BR12, L234): the anchor group aggregate guard, the anchor safety guard, `calculateGroupPlanning`,
// `toAnchorRow`, and the "anchor totals round once" tests. The anchor group feature is gone; every item uses `calculatePlanning`.
describe("applyRmPlanning on items (BR9, BR12)", () => {
  const response = (stock: number) => ({
    current_stock: stock, open_po_quantity: 0, total_need_horizon_effective: 2, total_forecast: 0,
    effective_safety_stock: 0, monthly_data: [], safety_stock: 0,
  }) as unknown as Parameters<typeof applyRmPlanning>[0];
  const context = (sourceMonthly: number[], sourceSafety: number) => ({
    item: { id: "x" }, monthsWindow: [], readMonths: [], sourceMonthly, sourceSafety,
    overrides: new Map(), locked: new Set(), workOrder: null, hiddenAt: null,
    mode: "FG_BOM", group: "FFO", supplierPriorityValid: true, purchaseCategory: null,
  }) as unknown as Parameters<typeof applyRmPlanning>[1];

  test("the recommendation covers need and safety with the live stock only: Open PO adds nothing and no anchor field exists", () => {
    const row = response(30);
    applyRmPlanning(row, context([40, 60], 10));
    expect(row.recommendation_quantity).toBe(80);
    expect(row.planning).not.toHaveProperty("anchor");
    expect(row).not.toHaveProperty("in_qc_quantity");
    expect(row).not.toHaveProperty("prodev_reservation");
  });

  test("an item keeps the unguarded sum and safety here; the BOM magnitude guard runs in the need source (BR7)", () => {
    expect(calculatePlanning([5e15, 5e15], [null, null], 2, 0, 0, 0).totalNeed).toBe(1e16);
    const row = response(1e16);
    applyRmPlanning(row, context([0, 0], 1e16));
    expect(row.effective_safety_stock).toBe(1e16);
  });
});

describe("calculatePlanning", () => {
  test("override 0 is applied, horizon 1 uses only the first month, comparison stays two months", () => {
    expect(calculatePlanning([40, 60], [0, null], 1, 10, 20, 5)).toEqual({
      effective: [0, 60],
      totalNeed: 0,
      twoMonths: 60,
      recommendation: 0,
    });
  });

  test("without override the horizon sum and recommendation use the source values", () => {
    const result = calculatePlanning([40, 60], [null, null], 2, 10, 20, 5);
    expect(result.totalNeed).toBe(100);
    expect(result.twoMonths).toBe(100);
    // 100 + 10 safety - 20 stock - 5 open po
    expect(result.recommendation).toBe(85);
  });

  test("recommendation never drops below zero", () => {
    expect(calculatePlanning([10], [null], 1, 0, 1000, 0).recommendation).toBe(0);
  });

  test("horizon slices the total but the two-month comparison is fixed", () => {
    const result = calculatePlanning([1, 2, 3, 4], [null, null, null, null], 1, 0, 0, 0);
    expect(result.totalNeed).toBe(1);
    expect(result.twoMonths).toBe(3);
  });

  test("keeps decimal precision with fractional source values", () => {
    const result = calculatePlanning([1.25, 2.5], [null, 0], 2, 0.25, 0, 0);
    expect(result.effective).toEqual([1.25, 0]);
    expect(result.totalNeed).toBe(1.25);
    expect(result.recommendation).toBe(1.5);
  });

  test("supports horizon 12 with zero-valued overrides", () => {
    const source = Array.from({ length: 12 }, (_, i) => i + 1);
    const overrides = source.map(() => 0);
    const result = calculatePlanning(source, overrides, 12, 0, 0, 0);
    expect(result.effective).toEqual(source.map(() => 0));
    expect(result.totalNeed).toBe(0);
    expect(result.recommendation).toBe(0);
  });
});

describe("resolvePlanningGroup", () => {
  test("preferred fragrance maps to FFO regardless of source", () => {
    expect(resolvePlanningGroup([{ is_fragrance: true, source: "IMPORT" }])).toBe("FFO");
    expect(resolvePlanningGroup([{ is_fragrance: true, source: "LOCAL" }])).toBe("FFO");
  });

  test("non-fragrance import and local map to their groups", () => {
    expect(resolvePlanningGroup([{ is_fragrance: false, source: "IMPORT" }])).toBe("FP_IMPORT");
    expect(resolvePlanningGroup([{ is_fragrance: false, source: "LOCAL" }])).toBe("FP_LOCAL");
  });

  test("zero or multiple valid preferred suppliers are invalid", () => {
    expect(resolvePlanningGroup([])).toBeNull();
    expect(resolvePlanningGroup([
      { is_fragrance: false, source: "LOCAL" },
      { is_fragrance: false, source: "IMPORT" },
    ])).toBeNull();
    expect(resolvePlanningGroup([
      { is_fragrance: true, source: "LOCAL" },
      { is_fragrance: true, source: "LOCAL" },
    ])).toBeNull();
  });
});

