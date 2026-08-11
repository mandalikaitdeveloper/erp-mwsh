// apps/api/src/test/forecast/forecast.engine.test.ts
import { describe, test, expect } from "bun:test";
import { linearRegression, runForecastEngine } from "../../modules/application/forecast/forecast.engine.js";

type ConcreteForecastModel = Exclude<Parameters<typeof runForecastEngine>[0], "AUTO">;
type ForecastSelectionMetric = NonNullable<Parameters<typeof runForecastEngine>[3]>["selectionMetric"];
const rollingOptions = { selectionMetric: "MAE", mapeThreshold: null, metricMode: "ROLLING" } as const;

const concreteModels = [
    "SIMPLE_MOVING_AVERAGE",
    "MA3",
    "WEIGHTED_MOVING_AVERAGE",
    "EXPONENTIAL_SMOOTHING",
    "HOLT_WINTERS",
    "LINEAR_REGRESSION",
    "ETS",
    "THETA",
] as const satisfies readonly ConcreteForecastModel[];

function bestConcreteModelForMetric(
    history: number[],
    horizon: number,
    selectionMetric: ForecastSelectionMetric,
): ConcreteForecastModel {
    const [first, ...rest] = concreteModels.map((model) =>
        runForecastEngine(model, history, horizon, {
            selectionMetric,
            mapeThreshold: null,
            metricMode: "ROLLING",
        }),
    );
    if (!first) throw new Error("concrete model list must not be empty");

    return rest.reduce((best, candidate) => {
        const bestScore = selectionMetric === "MAE" ? best.mae : best.mape;
        const candidateScore = selectionMetric === "MAE" ? candidate.mae : candidate.mape;
        if (candidateScore === null || !Number.isFinite(candidateScore)) return best;
        if (bestScore === null || !Number.isFinite(bestScore)) return candidate;
        return candidateScore < bestScore ? candidate : best;
    }, first).modelActuallyUsed;
}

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

    test("MA3 rolls each forecast into the next 3-point average", () => {
        const { forecasted, modelActuallyUsed } = runForecastEngine("MA3", [10, 20, 30, 40, 60], 3);
        expect(modelActuallyUsed).toBe("MA3");
        expect(forecasted[0]).toBeCloseTo((30 + 40 + 60) / 3, 5);
        expect(forecasted[1]).toBeCloseTo((40 + 60 + forecasted[0]!) / 3, 5);
        expect(forecasted[2]).toBeCloseTo((60 + forecasted[0]! + forecasted[1]!) / 3, 5);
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

    test("concrete models expose nullable rolling MAPE and finite MAE in rolling mode", () => {
        const result = runForecastEngine(
            "LINEAR_REGRESSION",
            [0, 10, 12, 15, 18, 21],
            2,
            rollingOptions,
        );

        expect(Number.isFinite(result.mae)).toBe(true);
        expect(result.mape).not.toBeNull();
        expect(Number.isFinite(result.mape!)).toBe(true);
    });

    test("LINEAR_REGRESSION defaults to legacy in-sample MAE", () => {
        const result = runForecastEngine("LINEAR_REGRESSION", [2, 4, 6, 8, 10], 3);

        expect(result.errors).toEqual([0, 0, 0, 0, 0]);
        expect(result.mae).toBe(0);
    });

    test("LINEAR_REGRESSION exposes the rolling one-step MAE oracle in rolling mode", () => {
        const result = runForecastEngine("LINEAR_REGRESSION", [2, 4, 6, 8, 10], 3, rollingOptions);

        expect(result.errors).toEqual([2, 0, 0, 0]);
        expect(result.mae).toBeCloseTo(0.5, 10);
    });

    test("MAPE excludes zero actual validation points", () => {
        const result = runForecastEngine(
            "SIMPLE_MOVING_AVERAGE",
            [10, 0, 20],
            1,
            { selectionMetric: "MAPE", mapeThreshold: null, metricMode: "ROLLING" },
        );

        expect(result.mape).not.toBeNull();
        expect(Number.isFinite(result.mape!)).toBe(true);
        expect(result.mape).toBeCloseTo(75, 5);
    });

    test("MAPE is null when every validation actual is zero", () => {
        const result = runForecastEngine(
            "LINEAR_REGRESSION",
            [0, 0, 0],
            1,
            { selectionMetric: "MAPE", mapeThreshold: null, metricMode: "ROLLING" },
        );

        expect(result.mape).toBeNull();
    });

    test("AUTO selects the independently best concrete model for the requested metric", () => {
        const history = [9, 40, 12, 55, 15, 70, 18, 85];
        const byMae = runForecastEngine("AUTO", history, 2, {
            selectionMetric: "MAE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        });
        const byMape = runForecastEngine("AUTO", history, 2, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        });

        expect(byMae.modelActuallyUsed).toBe(bestConcreteModelForMetric(history, 2, "MAE"));
        expect(byMape.modelActuallyUsed).toBe(bestConcreteModelForMetric(history, 2, "MAPE"));
    });

    test("AUTO falls back to the deterministic heuristic when all MAPE scores are null", () => {
        const result = runForecastEngine("AUTO", [0, 0], 1, {
            selectionMetric: "MAPE",
            mapeThreshold: 10,
            metricMode: "ROLLING",
        });

        expect(result.modelActuallyUsed).toBe("LINEAR_REGRESSION");
        expect(result.mape).toBeNull();
    });

    test("AUTO keeps the lowest MAPE when every model exceeds the threshold", () => {
        const history = [10, 30, 12, 40, 14, 50];
        const withoutThreshold = runForecastEngine("AUTO", history, 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        });
        const belowEveryScore = runForecastEngine("AUTO", history, 1, {
            selectionMetric: "MAPE",
            mapeThreshold: 0,
            metricMode: "ROLLING",
        });

        expect(belowEveryScore.modelActuallyUsed).toBe(withoutThreshold.modelActuallyUsed);
        expect(belowEveryScore.mape).toBe(withoutThreshold.mape);
    });

    test("AUTO defaults to legacy non-zero heuristic", () => {
        expect(runForecastEngine("AUTO", [0, 0, 5], 1).modelActuallyUsed).toBe("LINEAR_REGRESSION");
        expect(runForecastEngine("AUTO", [5, 5, 5], 1).modelActuallyUsed).toBe("WEIGHTED_MOVING_AVERAGE");
        expect(runForecastEngine("AUTO", [5, 5, 5, 5, 5, 5], 1).modelActuallyUsed).toBe("THETA");
        expect(runForecastEngine("AUTO", Array.from({ length: 12 }, () => 5), 1).modelActuallyUsed).toBe("ETS");
    });

    test("AUTO resolves equal rolling MAE scores by concrete model order in rolling mode", () => {
        const result = runForecastEngine("AUTO", [5, 5], 1, rollingOptions);

        expect(result.modelActuallyUsed).toBe("SIMPLE_MOVING_AVERAGE");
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
        expect(Number.isFinite(result.mae)).toBe(true);
        expect(result.mae).toBeGreaterThanOrEqual(0);
        expect(result.mape === null || Number.isFinite(result.mape)).toBe(true);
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
        expect(Number.isFinite(result.mae)).toBe(true);
        expect(result.mae).toBeGreaterThanOrEqual(0);
        expect(result.mape === null || Number.isFinite(result.mape)).toBe(true);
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
        const result = runForecastEngine("THETA", [2, 4, 6, 8, 10], 3);

        expect(result.forecasted).toHaveLength(3);
        expect(Math.abs(result.forecasted[0]! - 8.6384)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[1]! - 9.6384)).toBeLessThanOrEqual(1e-10);
        expect(Math.abs(result.forecasted[2]! - 10.6384)).toBeLessThanOrEqual(1e-10);
        expect(Number.isFinite(result.mae)).toBe(true);
        expect(result.mae).toBeGreaterThanOrEqual(0);
        expect(result.mape === null || Number.isFinite(result.mape)).toBe(true);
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
