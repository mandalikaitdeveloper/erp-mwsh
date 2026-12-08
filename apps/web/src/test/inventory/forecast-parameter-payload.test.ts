import { expect, test } from "vitest";
import { withRMForecastAccess } from "@/features/inventory/forecast-parameter-payload";

test("ordinary RM edits omit the masked z value while preserving other fields", () => {
    expect(withRMForecastAccess({ name: "RM edited", min_stock: 0, z_value: 1.65 }, false)).toEqual({ name: "RM edited", min_stock: 0 });
});

test("authorized RM requests preserve an explicit zero and the supplier data", () => {
    const rm = { name: "RM", unit: "PCS", z_value: 0, suppliers: [] };
    expect(withRMForecastAccess(rm, true)).toEqual(rm);
});
