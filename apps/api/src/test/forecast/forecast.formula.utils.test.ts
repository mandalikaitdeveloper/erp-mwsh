import { describe, expect, test } from "bun:test";
import {
    normalizeEngineForecast,
    resolveFinalForecast,
    resolveModelSafetyStock,
    roundSafetyStockRatio,
    safetyStockRatio,
} from "../../lib/planning/forecast.formula.utils.js";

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

describe("resolveModelSafetyStock", () => {
    const base = {
        engineMae: 40,
        firstForecast: 600,
        lastActual: 500,
        zValue: 1.65,
        leadTimeDays: 30,
        useLeadTime: false,
    };

    test("uses Z 1.65 and lead time 30 when the FG has no forecast parameter", () => {
        const result = resolveModelSafetyStock({ ...base, zValue: null, leadTimeDays: null, useLeadTime: true });

        expect(result.zValue).toBe(1.65);
        expect(result.leadTimeDays).toBe(30);
        expect(result.leadTimeFactor).toBe(1);
        expect(result.safetyStockQuantity).toBe(66);
    });

    test("keeps a lead time of 0 instead of the default", () => {
        const result = resolveModelSafetyStock({ ...base, leadTimeDays: 0, useLeadTime: true });

        expect(result.leadTimeDays).toBe(0);
        expect(result.leadTimeFactor).toBe(0);
        expect(result.safetyStockQuantity).toBe(0);
    });

    test("rounds the SS ratio to 2 decimals and reports the system ratio range", () => {
        const result = resolveModelSafetyStock({ ...base, firstForecast: 100_100, lastActual: 100 });

        expect(result.safetyStockRatio).toBeCloseTo(0.065934, 6);
        expect(result.roundedSafetyStockRatio).toBe(0.07);
        expect(result.systemRatio).toBe(100_000);
        expect(result.systemRatioOutOfRange).toBe(true);
    });
});

describe("roundSafetyStockRatio", () => {
    test("rounds a ratio to 2 decimals, half up", () => {
        expect(roundSafetyStockRatio(13.334013588089183)).toBe(13.33);
        expect(roundSafetyStockRatio(11)).toBe(11);
        expect(roundSafetyStockRatio(0.125)).toBe(0.13);
    });
});
