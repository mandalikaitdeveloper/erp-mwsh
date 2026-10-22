import { describe, expect, test } from "bun:test";
import {
    normalizeEngineForecast,
    resolveFinalForecast,
    safetyStockRatio,
} from "../../modules/application/forecast/internal/forecast.formula.utils.js";

describe("normalizeEngineForecast", () => {
    test("snaps a floating-point leftover below half a unit cent to 0", () => {
        expect(normalizeEngineForecast(1.7763568394002505e-15)).toBe(0);
        expect(normalizeEngineForecast(0.0049)).toBe(0);
    });

    test("keeps real values and maps non-finite or negative values to 0", () => {
        expect(normalizeEngineForecast(0.005)).toBe(0.005);
        expect(normalizeEngineForecast(123.456)).toBe(123.456);
        expect(normalizeEngineForecast(Number.NaN)).toBe(0);
        expect(normalizeEngineForecast(Number.POSITIVE_INFINITY)).toBe(0);
        expect(normalizeEngineForecast(-5)).toBe(0);
    });
});

describe("safetyStockRatio", () => {
    test("is 0 when the first forecast is a floating-point leftover", () => {
        expect(safetyStockRatio(3, 1.7763568394002505e-15)).toBe(0);
    });
});

describe("resolveFinalForecast", () => {
    test("never goes below 0 when the summed ratios are below -100", () => {
        expect(resolveFinalForecast(true, 1000, 0, -100, -50)).toBe(0);
        expect(resolveFinalForecast(false, 1000, 0, 0, -100)).toBe(0);
    });

    test("keeps the ratio formula above the floor", () => {
        expect(resolveFinalForecast(true, 1000, 10, 5, -5)).toBe(1100);
        expect(resolveFinalForecast(false, 1000, 10, 5, -5)).toBe(950);
    });
});
