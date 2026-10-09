import { expect, test } from "bun:test";
import { ownedWeeks, sumOutletSafetyStock } from "../../../lib/outlet-safety-stock.js";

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
