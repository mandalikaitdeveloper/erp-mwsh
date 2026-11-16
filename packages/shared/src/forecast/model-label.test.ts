import { describe, expect, test } from "bun:test";
import { canShowForecastModel, resolveForecastModel } from "./model-label.js";

describe("Forecast model label", () => {
    test("uses the saved model once across a uniform horizon", () => {
        const month = { model_used: "LINEAR_REGRESSION", status: "FINALIZED" } as const;
        expect(resolveForecastModel(Array.from({ length: 12 }, () => month))).toBe("LINEAR_REGRESSION");
        expect(resolveForecastModel([{ model_used: null, status: null }, month])).toBe("LINEAR_REGRESSION");
    });

    test("omits empty, mixed, and unresolved horizons", () => {
        expect(resolveForecastModel([])).toBeNull();
        expect(resolveForecastModel([{ model_used: null, status: null }])).toBeNull();
        const month = { model_used: "HOLT_WINTERS", status: "FINALIZED" } as const;
        for (const model_used of ["LINEAR_REGRESSION", "PERCENTAGE", "AUTO", null] as const) {
            expect(resolveForecastModel([month, { model_used, status: "DRAFT" }])).toBeNull();
        }
    });

    test("applies the configured method and FG status to each forecast", () => {
        expect(canShowForecastModel("FG", { forecast_method: "MODEL", fg_forecast_active: true })).toBe(true);
        expect(canShowForecastModel("RM", { forecast_method: "MODEL", fg_forecast_active: false })).toBe(true);
        expect(canShowForecastModel("RM", { forecast_method: "MODEL", fg_forecast_active: true })).toBe(false);
        expect(canShowForecastModel("FG", { forecast_method: "MODEL", fg_forecast_active: false })).toBe(false);
        expect(canShowForecastModel("FG", { forecast_method: "PERCENTAGE", fg_forecast_active: true })).toBe(false);
        expect(canShowForecastModel("RM", { forecast_method: "PERCENTAGE", fg_forecast_active: false })).toBe(false);
        expect(canShowForecastModel("FG", undefined)).toBe(false);
    });
});
