// apps/api/src/test/forecast/forecast.engine.test.ts
import { describe, test, expect } from "bun:test";
import { linearRegression, runForecastEngine } from "../../modules/application/forecast/forecast.engine.js";

const forecastHistories: Array<{
    name: string;
    history: number[];
    expectedZero?: boolean;
    expectedNonDecreasing?: boolean;
}> = [
    { name: "empty", history: [], expectedZero: true },
    { name: "single", history: [42] },
    { name: "all-zero", history: [0, 0, 0, 0], expectedZero: true },
    { name: "rising", history: [2, 4, 6, 8, 10, 12], expectedNonDecreasing: true },
];

const forecastModels = ["ETS", "THETA"] as const;

describe("linearRegression", () => {
    test("returns zero slope/intercept for empty series", () => {
        expect(linearRegression([])).toEqual({ slope: 0, intercept: 0 });
    });

    test("returns flat intercept for a single point", () => {
        expect(linearRegression([42])).toEqual({ slope: 0, intercept: 42 });
    });

    test("fits a perfectly linear series", () => {
        const { slope, intercept } = linearRegression([2, 4, 6, 8]);
        expect(slope).toBeCloseTo(2, 5);
        expect(intercept).toBeCloseTo(0, 5);
    });
});

describe("runForecastEngine", () => {
    test("LINEAR_REGRESSION projects forward on an empty history", () => {
        const { forecasted, modelActuallyUsed } = runForecastEngine("LINEAR_REGRESSION", [], 3);
        expect(modelActuallyUsed).toBe("LINEAR_REGRESSION");
        expect(forecasted).toEqual([0, 0, 0]);
    });

    test("SIMPLE_MOVING_AVERAGE averages the last 3 points", () => {
        const { forecasted } = runForecastEngine("SIMPLE_MOVING_AVERAGE", [10, 20, 30, 40, 60], 2);
        expect(forecasted[0]).toBeCloseTo((30 + 40 + 60) / 3, 5);
        expect(forecasted[1]).toBeCloseTo((30 + 40 + 60) / 3, 5);
    });

    test("WEIGHTED_MOVING_AVERAGE weights recent points heavier", () => {
        const { forecasted } = runForecastEngine("WEIGHTED_MOVING_AVERAGE", [10, 20], 1);
        expect(forecasted[0]).toBeCloseTo((10 * 1 + 20 * 2) / 3, 5);
    });

    test("HOLT_WINTERS falls back to Holt-linear under 12 points", () => {
        const shortSeries = [5, 10, 15, 20];
        const holtWinters = runForecastEngine("HOLT_WINTERS", shortSeries, 2);
        const holtLinear = runForecastEngine("EXPONENTIAL_SMOOTHING", shortSeries, 2);
        expect(holtWinters.forecasted).toEqual(holtLinear.forecasted);
    });

    test("AUTO picks LINEAR_REGRESSION under 3 non-zero points", () => {
        const { modelActuallyUsed } = runForecastEngine("AUTO", [0, 0, 5], 1);
        expect(modelActuallyUsed).toBe("LINEAR_REGRESSION");
    });

    test("AUTO picks WEIGHTED_MOVING_AVERAGE at 3-5 non-zero points", () => {
        const { modelActuallyUsed } = runForecastEngine("AUTO", [5, 5, 5], 1);
        expect(modelActuallyUsed).toBe("WEIGHTED_MOVING_AVERAGE");
    });

    test("AUTO picks THETA at 6-11 non-zero points", () => {
        const { modelActuallyUsed } = runForecastEngine("AUTO", [5, 5, 5, 5, 5, 5], 1);
        expect(modelActuallyUsed).toBe("THETA");
    });

    test("AUTO picks ETS at 12+ non-zero points", () => {
        const series = Array.from({ length: 12 }, (_, i) => 10 + i);
        const { modelActuallyUsed } = runForecastEngine("AUTO", series, 1);
        expect(modelActuallyUsed).toBe("ETS");
    });

    test("forecasted values are never negative", () => {
        const { forecasted } = runForecastEngine("LINEAR_REGRESSION", [10, 5, 0], 3);
        for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
    });
});

describe("runForecastEngine — ETS and THETA matrix", () => {
    for (const model of forecastModels) {
        for (const scenario of forecastHistories) {
            test(`${model} satisfies forecast invariants for ${scenario.name} history`, () => {
                const { history } = scenario;
                const result = runForecastEngine(model, history, 3);

                expect(result.modelActuallyUsed).toBe(model);
                expect(result.forecasted).toHaveLength(3);
                for (const value of result.forecasted) {
                    expect(Number.isFinite(value)).toBe(true);
                    expect(value).toBeGreaterThanOrEqual(0);
                }

                if (scenario.expectedZero) {
                    expect(result.forecasted).toEqual([0, 0, 0]);
                }
                if (scenario.expectedNonDecreasing) {
                    expect(result.forecasted[1]!).toBeGreaterThanOrEqual(result.forecasted[0]!);
                    expect(result.forecasted[2]!).toBeGreaterThanOrEqual(result.forecasted[1]!);
                }
            });
        }
    }
});

describe("runForecastEngine — ETS", () => {
    test("matches the literal Holt-linear oracle for an exact linear history", () => {
        // Initial level 2 and trend 2 fit every point exactly, then extend by +2.
        const result = runForecastEngine("ETS", [2, 4, 6, 8, 10], 3);

        expect(result.forecasted).toHaveLength(3);
        expect(Math.abs(result.forecasted[0]! - 12)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[1]! - 14)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[2]! - 16)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.mae)).toBeLessThanOrEqual(1e-10);
    });

    test("matches the literal additive-seasonal oracle for one complete cycle", () => {
        // Level 10, zero trend, and offsets [0, 2, -1, 3, ...] repeat the cycle exactly.
        const result = runForecastEngine(
            "ETS",
            [10, 12, 9, 13, 8, 14, 7, 15, 6, 16, 5, 17],
            4,
        );

        expect(result.forecasted).toHaveLength(4);
        expect(Math.abs(result.forecasted[0]! - 10)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[1]! - 12)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[2]! - 9)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[3]! - 13)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.mae)).toBeLessThanOrEqual(1e-10);
    });

    test("falls back to optimized Holt-linear under 12 points", () => {
        const { forecasted, modelActuallyUsed } = runForecastEngine("ETS", [5, 10, 15, 20], 2);
        expect(modelActuallyUsed).toBe("ETS");
        for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
    });

    test("matches or beats fixed-parameter HOLT_WINTERS's MAE on a 12-point series", () => {
        const series = [10, 12, 11, 15, 14, 16, 20, 19, 22, 21, 25, 24];
        const ets = runForecastEngine("ETS", series, 3);
        const hw = runForecastEngine("HOLT_WINTERS", series, 3);
        expect(ets.mae).toBeLessThanOrEqual(hw.mae + 1e-9);
    });

    test("forecasted values are never negative", () => {
        const { forecasted } = runForecastEngine("ETS", [10, 5, 0, 8, 12, 3, 0, 0, 4, 6, 9, 2], 3);
        for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
    });
});

describe("runForecastEngine — THETA", () => {
    test("matches the literal theta-line and SES oracle", () => {
        // Trend is 2t; SES(0.2) ends at 5.2768, whose half-sum gives these forecasts.
        // Fitted errors [0, 2, 3.6, 4.88, 5.904] average to MAE 3.2768.
        const result = runForecastEngine("THETA", [2, 4, 6, 8, 10], 3);

        expect(result.forecasted).toHaveLength(3);
        expect(Math.abs(result.forecasted[0]! - 8.6384)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[1]! - 9.6384)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[2]! - 10.6384)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.mae - 3.2768)).toBeLessThanOrEqual(1e-10);
    });

    test("returns zero forecast on empty history", () => {
        const { forecasted, modelActuallyUsed } = runForecastEngine("THETA", [], 3);
        expect(modelActuallyUsed).toBe("THETA");
        expect(forecasted).toEqual([0, 0, 0]);
    });

    test("projects an increasing sequence forward on a rising linear series", () => {
        const { forecasted } = runForecastEngine("THETA", [2, 4, 6, 8, 10], 3);
        expect(forecasted[0]).toBeGreaterThan(0);
        expect(forecasted[1]!).toBeGreaterThan(forecasted[0]!);
        expect(forecasted[2]!).toBeGreaterThan(forecasted[1]!);
    });

    test("forecasted values are never negative", () => {
        const { forecasted } = runForecastEngine("THETA", [10, 5, 0], 3);
        for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
    });
});
