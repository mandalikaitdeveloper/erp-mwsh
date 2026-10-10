import { expect, test } from "bun:test";
import { ownedWeeks, sumOutletSafetyStock, sumOutletSafetyStockMonthly } from "../../../lib/outlet-safety-stock.js";

const rows = ["A", "B"].flatMap(outlet_code => [11, 9, 15, 10].map((quantity, index) => ({
    outlet_code, product_code: "FG-1", date: `2026-11-${String(3 + index * 7).padStart(2, "0")}`, quantity,
})));

test("Forecast totals sum CEIL per outlet at fixed 80%, with no pagination", () => {
    const totals = sumOutletSafetyStock(ownedWeeks(2026, 11), rows, new Set(["A", "B"]), new Set(["FG-1"]));
    expect(totals.get("FG-1")).toBe(6);
});

test("Forecast totals exclude unknown outlets/products and dates outside owned weeks", () => {
    const totals = sumOutletSafetyStock(ownedWeeks(2026, 11), [
        ...rows,
        { outlet_code: "UNKNOWN", product_code: "FG-1", date: "2026-11-03", quantity: 1000 },
        { outlet_code: "A", product_code: "UNKNOWN", date: "2026-11-03", quantity: 1000 },
        { outlet_code: "A", product_code: "FG-1", date: "2026-11-30", quantity: 1000 },
    ], new Set(["A"]), new Set(["FG-1"]));
    expect([...totals]).toEqual([["FG-1", 3]]);
    expect(sumOutletSafetyStock(ownedWeeks(2026, 11), [], new Set(), new Set()).size).toBe(0);
});

test("Forecast monthly totals use sample SD across months, CEIL per outlet, fixed 80%", () => {
    const month = (outlet_code: string, quantities: number[]) => quantities.map((quantity) => ({ outlet_code, product_code: "FG-1", quantity }));
    // A: 30, 20, 40 → SD 10 → CEIL(8.42) = 9. B: 10, 10, 10 → 0. Unknown outlet ignored.
    const totals = sumOutletSafetyStockMonthly([
        [...month("A", [10, 20]), ...month("B", [10]), ...month("X", [500])],
        [...month("A", [20]), ...month("B", [5, 5])],
        [...month("A", [40]), ...month("B", [10])],
    ], new Set(["A", "B"]), new Set(["FG-1"]));
    expect(totals.get("FG-1")).toBe(9);
    expect(sumOutletSafetyStockMonthly([month("A", [30])], new Set(["A"]), new Set(["FG-1"])).get("FG-1")).toBe(0);
    expect(sumOutletSafetyStockMonthly([], new Set(), new Set()).size).toBe(0);
});
