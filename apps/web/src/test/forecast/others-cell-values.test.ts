import { describe, expect, it } from "vitest";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { othersCellValues } from "@/features/forecast/others/others-cell-values";

const month = (gross: number | null, base: number, final: number | null) => ({
    month: 1, year: 2026, base_forecast: base, gross_forecast: gross, final_forecast: final,
    trend: "STABLE", status: null, is_actionable: true, additional_ratio: 0,
    safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: null,
    mape: null, actual_sales: null,
}) satisfies ResponseForecastDTO["monthly_data"][number];

describe("othersCellValues", () => {
    it.each([
        { name: "fully allocated", data: month(100, 100, 0), expected: { input: 100, allocated: 100, net: 0 } },
        { name: "partly allocated", data: month(100, 100, 50), expected: { input: 100, allocated: 50, net: 50 } },
        { name: "unallocated", data: month(100, 100, 100), expected: { input: 100, allocated: 0, net: 100 } },
        { name: "missing gross uses base", data: month(null, 80, 80), expected: { input: 80, allocated: 0, net: 80 } },
        { name: "negative input", data: month(-5, -5, 0), expected: { input: -5, allocated: 0, net: 0 } },
        { name: "missing month", data: undefined, expected: { input: 0, allocated: 0, net: 0 } },
        { name: "missing final uses base", data: month(100, 100, null), expected: { input: 100, allocated: 0, net: 100 } },
    ])("$name", ({ data, expected }) => {
        expect(othersCellValues(data)).toEqual(expected);
    });
});
