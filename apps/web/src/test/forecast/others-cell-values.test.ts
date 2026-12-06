import { describe, expect, it } from "vitest";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { othersCellValues } from "@/features/forecast/others/others-cell-values";

const month = (gross: number | null, base: number, final: number) => ({
    month: 1, year: 2026, base_forecast: base, gross_forecast: gross, final_forecast: final,
    trend: "STABLE", status: null, is_actionable: true, additional_ratio: 0,
    safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: null,
    mape: null, actual_sales: null,
}) satisfies ResponseForecastDTO["monthly_data"][number];

describe("othersCellValues", () => {
    it.each([
        [month(100, 100, 0), { input: 100, allocated: 100, net: 0 }],
        [month(100, 100, 50), { input: 100, allocated: 50, net: 50 }],
        [month(100, 100, 100), { input: 100, allocated: 0, net: 100 }],
        [month(null, 80, 80), { input: 80, allocated: 0, net: 80 }],
        [month(-5, -5, 0), { input: -5, allocated: 0, net: 0 }],
        [undefined, { input: 0, allocated: 0, net: 0 }],
    ])("derives values", (data, expected) => {
        expect(othersCellValues(data)).toEqual(expected);
    });
});
