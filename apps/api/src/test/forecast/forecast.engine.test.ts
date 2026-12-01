// apps/api/src/test/forecast/forecast.engine.test.ts
import { describe, test, expect } from "bun:test";
import {
    linearRegression,
    pickAutoModel,
    runForecastEngine,
    windowMape,
    type ForecastEngineIncumbent,
} from "../../lib/planning/forecast.engine.js";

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

// Forecast model switch margin (docs/modules/forecast/model-switch-margin/README.md).
// The RM mode scores each model on its last 6 one-step points (BR2) and compares MAPE
// values rounded to 2 decimals (BR13).
const RM_WINDOW_POINTS = 6;
const rmWindowOptions = (incumbent?: ForecastEngineIncumbent) => ({
    selectionMetric: "MAPE" as const,
    mapeThreshold: null,
    metricMode: "ROLLING" as const,
    scoringWindow: RM_WINDOW_POINTS,
    incumbent,
});

// SMA (window 3) one-step forecasts are easy to compute by hand:
// [10, 20, …, 100] gives APE 50% at points 2–4, then 40, 33.33, 28.57, 25, 22.22, 20.
const TEN_MONTHS_RISING = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
// Same shape with actual 0 in month 6; SMA errors of points 5–10 are 20, 40, 40, 40, 40, 20.
const TEN_MONTHS_WITH_ZERO = [10, 20, 30, 40, 50, 0, 70, 80, 90, 100];
// No zero actual, so every candidate gets a MAPE, and the candidates score differently.
const ZIGZAG = [9, 40, 12, 55, 15, 70, 18, 85, 20, 95, 22, 110];

/** Window MAPE of each concrete model, as a manual RM-mode run scores it. */
const manualWindowScores = (history: number[]) =>
    concreteModels.map((model) => ({
        model,
        mape: runForecastEngine(model, history, 1, rmWindowOptions()).mape,
    }));

/** The worst and the best candidate of ZIGZAG and their difference in hundredths. */
const zigzagExtremes = () => {
    const scores = manualWindowScores(ZIGZAG);
    for (const score of scores) {
        if (score.mape === null) throw new Error(`${score.model} has no MAPE on ZIGZAG`);
    }
    const sorted = [...scores].sort((a, b) => a.mape! - b.mape!);
    const best = scores.find((score) => score.mape === sorted[0]!.mape)!;
    const worst = sorted[sorted.length - 1]!;
    const gap = Math.round(worst.mape! * 100) - Math.round(best.mape! * 100);
    if (gap < 2) throw new Error("ZIGZAG needs a gap of at least 0.02 between the worst and the best MAPE");
    return { best, worst, gap: gap / 100 };
};

describe("windowMape", () => {
    test("keeps only the last points of the window", () => {
        const points = [
            { actual: 100, forecast: 200 },
            { actual: 100, forecast: 110 },
            { actual: 100, forecast: 130 },
        ];

        expect(windowMape(points, 2)).toBe(20);
    });

    test("keeps a point with actual 0 in the window without an APE", () => {
        const points = [
            { actual: 100, forecast: 190 },
            { actual: 0, forecast: 50 },
            { actual: 100, forecast: 110 },
        ];

        expect(windowMape(points, 2)).toBe(10);
    });

    test("returns null when no point of the window has an APE", () => {
        expect(windowMape([{ actual: 0, forecast: 5 }], 6)).toBeNull();
        expect(windowMape([], 6)).toBeNull();
    });

    test("rounds half away from zero to 2 decimals", () => {
        // APE 10.005% would round down with Math.round(10.005 * 100) / 100 = 10.
        expect(windowMape([{ actual: 200, forecast: 220.01 }], 6)).toBe(10.01);
        expect(windowMape([{ actual: 3, forecast: 4 }], 6)).toBe(33.33);
    });
});

describe("pickAutoModel", () => {
    const flatScores = { SIMPLE_MOVING_AVERAGE: 20, MA3: 20, WEIGHTED_MOVING_AVERAGE: 20, EXPONENTIAL_SMOOTHING: 20, HOLT_WINTERS: 20, LINEAR_REGRESSION: 20 };

    test("compares in hundredths, so 18.30 − 16.30 is not more than 2 (BR6, BR13)", () => {
        const decision = pickAutoModel({
            scores: { ...flatScores, ETS: 16.3, THETA: 18.3 },
            previousModel: "THETA",
            margin: 2,
            threshold: null,
            history: [],
        });

        expect(decision).toEqual({
            chosenModel: "THETA",
            chosenMape: 18.3,
            previousModel: "THETA",
            previousMape: 18.3,
            bestModel: "ETS",
            bestMape: 16.3,
            reason: "KEPT",
        });
    });

    test("rounds the previous MAPE before the threshold check (BR5, BR13)", () => {
        const decision = pickAutoModel({
            scores: { ...flatScores, ETS: 14.5, THETA: 15.104 },
            previousModel: "THETA",
            margin: 2,
            threshold: 15.1,
            history: [],
        });

        expect(decision.reason).toBe("KEPT");
        expect(decision.previousMape).toBe(15.1);
    });

    test("treats a previous model without a MAPE as no previous model (BR4)", () => {
        const decision = pickAutoModel({
            scores: { ...flatScores, ETS: 16, THETA: null },
            previousModel: "THETA",
            margin: 2,
            threshold: null,
            history: [],
        });

        expect(decision).toEqual({
            chosenModel: "ETS",
            chosenMape: 16,
            previousModel: "THETA",
            previousMape: null,
            bestModel: "ETS",
            bestMape: 16,
            reason: "NEW",
        });
    });

    test("keeps the previous model when it is the best (BR7)", () => {
        const decision = pickAutoModel({
            scores: { ...flatScores, ETS: 16, THETA: 12 },
            previousModel: "THETA",
            margin: 2,
            threshold: null,
            history: [],
        });

        expect(decision.chosenModel).toBe("THETA");
        expect(decision.reason).toBe("KEPT");
    });

    test("keeps the previous model in the decision when no candidate has a MAPE (BR3, BR12)", () => {
        const decision = pickAutoModel({
            scores: {},
            previousModel: "THETA",
            margin: 2,
            threshold: 15,
            history: [5, 5, 5],
        });

        expect(decision).toEqual({
            chosenModel: "WEIGHTED_MOVING_AVERAGE",
            chosenMape: null,
            previousModel: "THETA",
            previousMape: null,
            bestModel: null,
            bestMape: null,
            reason: "NO_MAPE",
        });
    });

    test("margin 0 takes the lowest MAPE also without a previous model (BR8)", () => {
        const decision = pickAutoModel({
            scores: { ...flatScores, ETS: 16, THETA: 18 },
            previousModel: null,
            margin: 0,
            threshold: null,
            history: [],
        });

        expect(decision.chosenModel).toBe("ETS");
        expect(decision.reason).toBe("MARGIN_OFF");
        expect(decision.previousModel).toBeNull();
    });
});

describe("runForecastEngine — RM mode scoring window", () => {
    test("AC11 scores a candidate on points 5–10 only, not on points 2–10", () => {
        const manual = runForecastEngine("SIMPLE_MOVING_AVERAGE", TEN_MONTHS_RISING, 1, rmWindowOptions());

        // (40 + 33.333 + 28.571 + 25 + 22.222 + 20) ÷ 6 = 28.1878 → 28.19; all 9 points: 35.46.
        expect(manual.mape).toBe(28.19);
        expect(manual.mae).toBeCloseTo(20, 10);
        expect(manual.errors).toEqual([20, 20, 20, 20, 20, 20]);
    });

    test("AC11 Auto scores the previous model on the same window", () => {
        const auto = runForecastEngine("AUTO", TEN_MONTHS_RISING, 1, rmWindowOptions({
            previousModel: "SIMPLE_MOVING_AVERAGE",
            margin: 2,
            threshold: null,
        }));

        expect(auto.decision?.previousModel).toBe("SIMPLE_MOVING_AVERAGE");
        expect(auto.decision?.previousMape).toBe(28.19);
    });

    test("AC12 leaves the point with actual 0 out of the mean and keeps the window at 6 points", () => {
        const result = runForecastEngine("SIMPLE_MOVING_AVERAGE", TEN_MONTHS_WITH_ZERO, 1, rmWindowOptions());

        // (40 + 57.143 + 50 + 44.444 + 20) ÷ 5 = 42.3175 → 42.32; MAE (20 + 4 × 40 + 20) ÷ 6.
        expect(result.mape).toBe(42.32);
        expect(result.mae).toBeCloseTo(200 / 6, 10);
    });

    test("AC27 scores 3 points for 4 months of usage, without a point for the first month", () => {
        const result = runForecastEngine("SIMPLE_MOVING_AVERAGE", [100, 50, 100, 120], 1, rmWindowOptions());

        // (100 + 25 + 30.556) ÷ 3 = 51.8519 → 51.85.
        expect(result.mape).toBe(51.85);
        expect(result.errors).toHaveLength(3);
    });

    test("AC27 scores the last 6 of 13 points for a 14-month history", () => {
        const history = Array.from({ length: 14 }, (_, index) => (index + 1) * 10);

        const result = runForecastEngine("SIMPLE_MOVING_AVERAGE", history, 1, rmWindowOptions());

        // SMA APE of point k is 200 ÷ k for k ≥ 4; points 9–14: 106.741 ÷ 6 = 17.7902 → 17.79.
        expect(result.mape).toBe(17.79);
        expect(result.errors).toHaveLength(6);
    });

    test("a manual model without the window keeps every point and an unrounded MAPE", () => {
        const result = runForecastEngine("SIMPLE_MOVING_AVERAGE", TEN_MONTHS_RISING, 1, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        });

        expect(result.mape).toBeCloseTo(319.126984 / 9, 5);
        expect(result.errors).toHaveLength(9);
        expect(result.decision).toBeUndefined();
    });

    test("a manual model with an incumbent returns no decision", () => {
        const result = runForecastEngine("THETA", ZIGZAG, 1, rmWindowOptions({
            previousModel: "ETS",
            margin: 2,
            threshold: null,
        }));

        expect(result.modelActuallyUsed).toBe("THETA");
        expect(result.decision).toBeUndefined();
    });
});

describe("runForecastEngine — RM mode Auto pick", () => {
    test("AC1 changes to the best model when the gap is more than the margin", () => {
        const { best, worst, gap } = zigzagExtremes();

        const result = runForecastEngine("AUTO", ZIGZAG, 2, rmWindowOptions({
            previousModel: worst.model,
            margin: Math.round((gap - 0.01) * 100) / 100,
            threshold: null,
        }));

        expect(result.modelActuallyUsed).toBe(best.model);
        expect(result.mape).toBe(best.mape);
        expect(result.decision).toEqual({
            chosenModel: best.model,
            chosenMape: best.mape,
            previousModel: worst.model,
            previousMape: worst.mape,
            bestModel: best.model,
            bestMape: best.mape,
            reason: "MARGIN",
        });
    });

    test("AC2 keeps the previous model and its forecast and MAPE when the gap is below the margin", () => {
        const { best, worst, gap } = zigzagExtremes();

        const result = runForecastEngine("AUTO", ZIGZAG, 2, rmWindowOptions({
            previousModel: worst.model,
            margin: Math.round((gap + 1) * 100) / 100,
            threshold: null,
        }));
        const previousRun = runForecastEngine(worst.model, ZIGZAG, 2, rmWindowOptions());

        expect(result.modelActuallyUsed).toBe(worst.model);
        expect(result.forecasted).toEqual(previousRun.forecasted);
        expect(result.mape).toBe(worst.mape);
        expect(result.decision?.reason).toBe("KEPT");
        expect(result.decision?.bestModel).toBe(best.model);
    });

    test("AC3 keeps the previous model when the gap equals the margin", () => {
        const { worst, gap } = zigzagExtremes();

        const result = runForecastEngine("AUTO", ZIGZAG, 2, rmWindowOptions({
            previousModel: worst.model,
            margin: gap,
            threshold: null,
        }));

        expect(result.modelActuallyUsed).toBe(worst.model);
        expect(result.decision?.reason).toBe("KEPT");
    });

    test("AC4 changes to the best model without the margin check when the previous MAPE is above the threshold", () => {
        const { best, worst, gap } = zigzagExtremes();

        const result = runForecastEngine("AUTO", ZIGZAG, 2, rmWindowOptions({
            previousModel: worst.model,
            margin: Math.round((gap + 1) * 100) / 100,
            threshold: Math.round((worst.mape! - 0.01) * 100) / 100,
        }));

        expect(result.modelActuallyUsed).toBe(best.model);
        expect(result.decision?.reason).toBe("THRESHOLD");
    });

    test("AC5 keeps the previous model when its MAPE equals the threshold and the gap is within the margin", () => {
        const { worst, gap } = zigzagExtremes();

        const result = runForecastEngine("AUTO", ZIGZAG, 2, rmWindowOptions({
            previousModel: worst.model,
            margin: gap,
            threshold: worst.mape,
        }));

        expect(result.modelActuallyUsed).toBe(worst.model);
        expect(result.decision?.reason).toBe("KEPT");
    });

    test("AC6 takes the best model with reason NEW without a previous model", () => {
        const { best } = zigzagExtremes();

        const result = runForecastEngine("AUTO", ZIGZAG, 2, rmWindowOptions({
            previousModel: null,
            margin: 2,
            threshold: null,
        }));

        expect(result.modelActuallyUsed).toBe(best.model);
        expect(result.decision?.reason).toBe("NEW");
        expect(result.decision?.previousModel).toBeNull();
    });

    test("AC7 keeps the fallback pick with reason NO_MAPE when no candidate has a MAPE", () => {
        const result = runForecastEngine("AUTO", [0, 0], 1, rmWindowOptions({
            previousModel: null,
            margin: 2,
            threshold: null,
        }));

        expect(result.modelActuallyUsed).toBe("LINEAR_REGRESSION");
        expect(result.mape).toBeNull();
        expect(result.decision).toEqual({
            chosenModel: "LINEAR_REGRESSION",
            chosenMape: null,
            previousModel: null,
            previousMape: null,
            bestModel: null,
            bestMape: null,
            reason: "NO_MAPE",
        });
    });

    test("AC8 margin 0 takes the first lowest MAPE in candidate order and still records the previous model", () => {
        // Every candidate forecasts a flat history exactly: all MAPE values are 0.00.
        const result = runForecastEngine("AUTO", [5, 5, 5, 5, 5, 5, 5, 5], 1, rmWindowOptions({
            previousModel: "THETA",
            margin: 0,
            threshold: null,
        }));

        expect(result.modelActuallyUsed).toBe("SIMPLE_MOVING_AVERAGE");
        expect(result.decision).toEqual({
            chosenModel: "SIMPLE_MOVING_AVERAGE",
            chosenMape: 0,
            previousModel: "THETA",
            previousMape: 0,
            bestModel: "SIMPLE_MOVING_AVERAGE",
            bestMape: 0,
            reason: "MARGIN_OFF",
        });
    });

    test("AC14 Auto without the new options takes the lowest MAPE and returns no decision", () => {
        const result = runForecastEngine("AUTO", ZIGZAG, 2, {
            selectionMetric: "MAPE",
            mapeThreshold: null,
            metricMode: "ROLLING",
        });

        expect(result.modelActuallyUsed).toBe(bestConcreteModelForMetric(ZIGZAG, 2, "MAPE"));
        expect(result.decision).toBeUndefined();
    });

    test("AC24 compares MAPE values rounded to 2 decimals", () => {
        const decision = pickAutoModel({
            scores: { ETS: 16.0, THETA: 18.004, SIMPLE_MOVING_AVERAGE: 20 },
            previousModel: "THETA",
            margin: 2,
            threshold: null,
            history: [],
        });

        expect(decision.chosenModel).toBe("THETA");
        expect(decision.reason).toBe("KEPT");
        expect(decision.previousMape).toBe(18);
        expect(decision.chosenMape).toBe(18);
        expect(decision.bestMape).toBe(16);
    });
});
