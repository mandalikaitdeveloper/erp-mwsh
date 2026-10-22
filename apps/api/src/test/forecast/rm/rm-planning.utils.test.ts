import { describe, expect, test } from "bun:test";
import {
  calculateGroupPlanning,
  calculatePlanning,
  resolvePlanningGroup,
} from "../../../modules/application/forecast/rm/internal/rm-planning.utils.js";
import { applyRmPlanning, toAnchorRow } from "../../../modules/application/forecast/rm/internal/rm-planning.read.shared.js";

describe("BR12 aggregate magnitude guard (C4)", () => {
  test("a group RM sums two months of 5e15 past the BOM magnitude and answers 400", () => {
    expect(() => calculateGroupPlanning([5e15, 5e15], [null, null], 2, 0, 0, 0)).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  test("an RM outside a group keeps the unguarded sum (C17)", () => {
    expect(calculatePlanning([5e15, 5e15], [null, null], 2, 0, 0, 0).totalNeed).toBe(1e16);
  });

  test("the anchor row sums sheets over the horizon and answers 400 past the limit", () => {
    const anchor = {
      role: "ANCHOR" as const, groupId: 1, groupName: "G", sheets: [5e15, 5e15], packs: [1, 1],
      pairedFgStock: 0, stock: 0, coverageMonths: null, uncovered: [], minimumOrderPacks: null, minimumOrderStockQuantity: null,
    };
    const ctx = { overrides: new Map(), readMonths: [], rm: { id: "x" } } as unknown as Parameters<typeof toAnchorRow>[1];
    expect(() => toAnchorRow(anchor, ctx, 2)).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
});

describe("BR12 combined safety guard (r4 C4)", () => {
  // Stock covers the combined safety, so the recommendation is 0 and the sums alone do not overflow.
  const run = (mode: "FG_BOM" | "RM_ENGINE", anchor: boolean) => {
    const response = {
      current_stock: 1e16, open_po_quantity: 0, total_need_horizon_effective: 2, total_forecast: 0,
      effective_safety_stock: 0, monthly_data: [], safety_stock: 0,
    } as unknown as Parameters<typeof applyRmPlanning>[0];
    const ctx = {
      rm: { id: "x" }, monthsWindow: [], readMonths: [], sourceMonthly: [0, 0], sourceSafety: 5e15,
      sourceOutletSafety: 5e15, overrides: new Map(), locked: new Set(), workOrder: null, hiddenAt: null,
      mode, group: "TESTER", supplierPriorityValid: true,
      anchor: anchor
        ? { role: "ANCHOR", groupId: 1, groupName: "G", sheets: [0, 0], packs: [0, 0], pairedFgStock: 0, coverageMonths: null, uncovered: [], minimumOrderPacks: null, minimumOrderStockQuantity: null }
        : undefined,
    } as unknown as Parameters<typeof applyRmPlanning>[1];
    applyRmPlanning(response, ctx);
    return response;
  };

  test.each(["FG_BOM", "RM_ENGINE"] as const)("a group RM answers 400 when BOM and outlet safety sum past the limit (%s)", (mode) => {
    expect(() => run(mode, true)).toThrow(expect.objectContaining({ statusCode: 400 }));
  });

  test.each(["FG_BOM", "RM_ENGINE"] as const)("an RM outside a group keeps the unguarded combined safety (C17, %s)", (mode) => {
    expect(run(mode, false).total_safety_stock).toBe(1e16);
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

describe("audit #14: anchor totals round once", () => {
  test("total sheets and packs are the rounded sum of the exact months, not the sum of rounded months", () => {
    const anchor = {
      role: "ANCHOR" as const, groupId: 1, groupName: "G",
      // Three months of 1.004 sheets: rounded months 1.00 × 3 = 3.00, exact sum 3.012 → 3.01.
      sheets: [1, 1, 1], packs: [0.01, 0.01, 0.01],
      sheetsExact: [1.004, 1.004, 1.004], packsExact: [0.01004, 0.01004, 0.01004],
      pairedFgStock: 0, stock: 0, coverageMonths: null, uncovered: [], minimumOrderPacks: null, minimumOrderStockQuantity: null,
    };
    const ctx = { overrides: new Map(), readMonths: [], rm: { id: "x" } } as unknown as Parameters<typeof toAnchorRow>[1];
    expect(toAnchorRow(anchor, ctx, 3)).toMatchObject({ sheets: 3.01, packs: 0.03 });
  });
});

describe("review F5: group planning sums exact months and rounds once", () => {
  test("three months of 1.004 KG give total 3.01, not 3 × 1.00", () => {
    const result = calculateGroupPlanning([1, 1, 1], [null, null, null], 3, 0, 0, 0, [1.004, 1.004, 1.004]);
    expect(result.totalNeed).toBe(3.01);
    expect(result.recommendation).toBe(3.01);
    expect(result.effective).toEqual([1, 1, 1]);
  });

  test("an override month uses the override, other months the exact source", () => {
    const result = calculateGroupPlanning([1, 1], [5, null], 2, 0, 0, 0, [1.004, 1.004]);
    expect(result.totalNeed).toBe(6);
  });
});

