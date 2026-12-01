import { ForecastDisplayModelSchema } from "@erp/shared/forecast/model-label";
import { describe, expect, it } from "vitest";
import { formatForecastModelLabel, formatForecastModelName } from "@/features/forecast/model-label";

const EXPECTED_NAMES = {
    SIMPLE_MOVING_AVERAGE: "Simple Moving Average",
    MA3: "Moving Average 3 Bulan",
    WEIGHTED_MOVING_AVERAGE: "Weighted Moving Average",
    EXPONENTIAL_SMOOTHING: "Exponential Smoothing",
    HOLT_WINTERS: "Holt-Winters",
    LINEAR_REGRESSION: "Regresi linear",
    ETS: "ETS (Error-Trend-Seasonality)",
    THETA: "Theta",
} as const;

describe("forecast model name and label", () => {
    it("returns the compact name for each display model", () => {
        expect(Object.keys(EXPECTED_NAMES).sort()).toEqual([...ForecastDisplayModelSchema.options].sort());
        for (const [model, name] of Object.entries(EXPECTED_NAMES)) {
            expect(formatForecastModelName(model)).toBe(name);
        }
    });

    it.each(["AUTO", "PERCENTAGE", "UNKNOWN_MODEL", null, 42])("returns null for %s", value => {
        expect(formatForecastModelName(value)).toBeNull();
        expect(formatForecastModelLabel(value)).toBeNull();
    });

    it("keeps the label text with the Model prefix", () => {
        expect(formatForecastModelLabel("LINEAR_REGRESSION")).toBe("Model · Regresi linear");
        expect(formatForecastModelLabel("HOLT_WINTERS")).toBe("Model · Holt-Winters");
    });
});
