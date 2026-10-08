import { expect, test } from "vitest";
import { withFGForecastAccess, withRMForecastAccess } from "@/features/inventory/forecast-parameter-payload";

test("ordinary Master edits omit masked/default planning values while preserving other fields", () => {
    const fg = { name: "FG edited", is_others: false, z_value: 1.65, lead_time: 30, distribution_percentage: 0, safety_percentage: null };
    expect(withFGForecastAccess(fg, false)).toEqual({ name: "FG edited", is_others: false });
    expect(fg.z_value).toBe(1.65);
    expect(withRMForecastAccess({ name: "RM edited", min_stock: 0, z_value: 1.65 }, false)).toEqual({ name: "RM edited", min_stock: 0 });
});

test("authorized requests preserve explicit null/zero and grouping or supplier data", () => {
    const fg = { code: "FG", name: "FG", size: 100, forecast_group: null, z_value: null, lead_time: 0, distribution_percentage: 0, safety_percentage: 0 };
    const rm = { name: "RM", unit: "PCS", z_value: 0, suppliers: [] };
    expect(withFGForecastAccess(fg, true)).toEqual(fg);
    expect(withRMForecastAccess(rm, true)).toEqual(rm);
});
