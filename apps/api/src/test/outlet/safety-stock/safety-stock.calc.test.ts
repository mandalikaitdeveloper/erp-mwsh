import { expect, test } from "bun:test";
import {
    MIN_ACTIVE_WEEKS,
    calculateSafetyStock,
    summarizeRatio,
    matchesSafetyStockSearch,
} from "../../../modules/application/outlet/safety-stock/safety-stock.utils.js";

const Z80 = 0.8416212335729143;

test("summary search selects products without dropping other outlets from the aggregate", () => {
    const rows = [
        { outlet_code: "A", outlet_name: "Toko Bandung", product_code: "FG-1", product_name: "Parfum" },
        { outlet_code: "B", outlet_name: "Toko Jakarta", product_code: "FG-1", product_name: "Parfum" },
    ];
    expect(rows.filter(row => matchesSafetyStockSearch(row, "parfum", true))).toHaveLength(2);
    expect(rows.filter(row => matchesSafetyStockSearch(row, "Bandung", true))).toHaveLength(0);
    expect(rows.filter(row => matchesSafetyStockSearch(row, "Bandung", false))).toHaveLength(1);
    expect(rows.filter(row => matchesSafetyStockSearch(row, undefined, true))).toHaveLength(2);
});

test("sample standard deviation with four weeks matches the legacy example", () => {
    const result = calculateSafetyStock([11, 9, 15, 10], Z80);
    expect(result.total_sales).toBe(45);
    expect(result.weekly_average).toBe(11.25);
    expect(result.standard_deviation).toBeCloseTo(2.62996, 5);
    // SD 2.63 × Z80 = 2.21 → ROUND 2 (the spreadsheet rounds, it does not round up).
    expect(result.safety_stock).toBe(2);
    expect(result.buffer_weeks).toBeCloseTo(0.17778, 4);
});

test("five-week months use n − 1 and round per pair", () => {
    const result = calculateSafetyStock([10, 10, 10, 10, 20], Z80);
    expect(result.weekly_average).toBe(12);
    expect(result.standard_deviation).toBeCloseTo(4.4721, 4);
    expect(result.safety_stock).toBe(4);
});

test("no rounding happens before the final ROUND: two-decimal SD would change the answer", () => {
    // Raw SD ≈ 7.72442 × Z = 6.501 → 7; SD rounded to 7.72 × Z = 6.498 → 6.
    const result = calculateSafetyStock([0, 0, 2, 16], Z80);
    expect(result.standard_deviation).toBeCloseTo(7.72442015, 6);
    expect(result.safety_stock).toBe(7);
});

test("zero and constant series produce zero safety stock and null buffer for zero sales", () => {
    expect(calculateSafetyStock([0, 0, 0, 0], Z80)).toMatchObject({ total_sales: 0, safety_stock: 0, buffer_weeks: null, standard_deviation: 0 });
    expect(calculateSafetyStock([7, 7, 7, 7], Z80)).toMatchObject({ standard_deviation: 0, safety_stock: 0, buffer_weeks: 0 });
});

test("insufficient history is flagged below the minimum number of active weeks", () => {
    expect(MIN_ACTIVE_WEEKS).toBe(3);
    expect(calculateSafetyStock([5, 0, 0, 0], Z80).insufficient_history).toBe(true);
    expect(calculateSafetyStock([1, 2, 3, 0], Z80).insufficient_history).toBe(false);
});

test("ratio and buffer percentage are null when their denominator is zero", () => {
    const ok = summarizeRatio(90, 6);
    expect(ok.sales_to_stock_ratio).toBe(15);
    expect(ok.buffer_percentage).toBeCloseTo(6.6667, 3);
    expect(summarizeRatio(90, 0)).toEqual({ sales_to_stock_ratio: null, buffer_percentage: 0 });
    expect(summarizeRatio(0, 0)).toEqual({ sales_to_stock_ratio: null, buffer_percentage: null });
});

test("two outlets with identical series sum per-outlet ROUND values, not the combined SD", () => {
    const one = calculateSafetyStock([12, 8, 15, 11], Z80).safety_stock;
    const combined = calculateSafetyStock([24, 16, 30, 22], Z80).safety_stock;
    expect(one + one).toBe(4);
    expect(combined).toBe(5);
});
