/**
 * Pure-math forecasting engine. No Prisma import (D1) — the caller
 * (forecast.service.ts) supplies plain number[] history and consumes plain
 * number[] projections.
 */

function computeMAE(actual: number[], fitted: number[]): { mae: number; errors: number[] } {
    if (actual.length === 0) return { mae: 0, errors: [] };
    const errors: number[] = [];
    let sumError = 0;
    for (let i = 0; i < actual.length; i++) {
        const err = Math.abs((actual[i] ?? 0) - (fitted[i] ?? 0));
        errors.push(err);
        sumError += err;
    }
    return { mae: sumError / actual.length, errors };
}

export function linearRegression(ys: number[]): { slope: number; intercept: number } {
    const n = ys.length;
    if (n === 0) return { slope: 0, intercept: 0 };
    if (n === 1) return { slope: 0, intercept: ys[0]! };

    const sumX = (n * (n + 1)) / 2;
    const sumX2 = (n * (n + 1) * (2 * n + 1)) / 6;
    const sumY = ys.reduce((a, b) => a + b, 0);
    const sumXY = ys.reduce((acc, y, i) => acc + (i + 1) * y, 0);

    const denom = n * sumX2 - sumX * sumX;
    if (denom === 0) return { slope: 0, intercept: sumY / n };

    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;
    return { slope, intercept };
}

type EngineResult = { forecasted: number[]; mae: number; errors: number[] };

function runLinearRegression(series: number[], horizon: number): EngineResult {
    const n = series.length;
    const { slope, intercept } = linearRegression(series);
    const fitted = series.map((_, i) => Math.max(0, intercept + slope * (i + 1)));
    const { mae, errors } = computeMAE(series, fitted);
    const forecasted = Array.from({ length: horizon }, (_, i) =>
        Math.max(0, intercept + slope * (n + i + 1)),
    );
    return { forecasted, mae, errors };
}

function runSMA(series: number[], horizon: number, window = 3): EngineResult {
    if (series.length === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    const slice = series.slice(-window);
    const avg = slice.length > 0 ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
    const { mae, errors } = computeMAE(series, series.map(() => avg));
    return { forecasted: Array.from({ length: horizon }, () => avg), mae, errors };
}

function runMA3(series: number[], horizon: number): EngineResult {
    if (series.length === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    const window = 3;
    const values = [...series];
    const forecasted: number[] = [];
    for (let i = 0; i < horizon; i++) {
        const slice = values.slice(-window);
        const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
        forecasted.push(avg);
        values.push(avg);
    }
    const { mae, errors } = computeMAE(series, series.map((_, i) => {
        const slice = series.slice(Math.max(0, i - window), i);
        return slice.length > 0 ? slice.reduce((a, b) => a + b, 0) / slice.length : series[i]!;
    }));
    return { forecasted, mae, errors };
}

function runWMA(series: number[], horizon: number): EngineResult {
    const n = series.length;
    if (n === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    if (n === 1) return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

    const weightSum = (n * (n + 1)) / 2;
    const weightedSum = series.reduce((acc, val, i) => acc + val * (i + 1), 0);
    const value = weightedSum / weightSum;

    const { mae, errors } = computeMAE(series, series.map(() => value));
    return { forecasted: Array.from({ length: horizon }, () => value), mae, errors };
}

function runHoltLinear(
    series: number[],
    horizon: number,
    alpha = 0.3,
    beta = 0.1,
): EngineResult {
    if (series.length === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    if (series.length === 1) return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

    let level = series[0]!;
    let trend = series.length > 1 ? (series[1] ?? 0) - (series[0] ?? 0) : 0;
    const fitted: number[] = [level];

    for (let i = 1; i < series.length; i++) {
        const prevLevel = level;
        fitted.push(Math.max(0, level + trend));
        level = alpha * (series[i] ?? 0) + (1 - alpha) * (level + trend);
        trend = beta * (level - prevLevel) + (1 - beta) * trend;
    }

    const { mae, errors } = computeMAE(series, fitted);
    const forecasted = Array.from({ length: horizon }, (_, i) =>
        Math.max(0, level + (i + 1) * trend),
    );
    return { forecasted, mae, errors };
}

function runHoltWintersAdditive(
    series: number[],
    horizon: number,
    seasonLength = 12,
    alpha = 0.2,
    beta = 0.1,
    gamma = 0.1,
): EngineResult {
    if (series.length < seasonLength) return runHoltLinear(series, horizon, alpha, beta);

    let l = series[0]!;
    let t = 0;
    for (let i = 0; i < seasonLength; i++) {
        t += (Number(series[i + seasonLength] ?? series[i]) - Number(series[i])) / seasonLength;
    }
    t /= seasonLength;

    const s: number[] = series.slice(0, seasonLength).map((v) => Number(v) - l);
    const fitted: number[] = [];

    for (let i = 0; i < series.length; i++) {
        const idx = i % seasonLength;
        fitted.push(Math.max(0, l + t + s[idx]!));
        const prevLevel = l;
        l = alpha * (Number(series[i]) - s[idx]!) + (1 - alpha) * (l + t);
        t = beta * (l - prevLevel) + (1 - beta) * t;
        s[idx] = gamma * (Number(series[i]) - l) + (1 - gamma) * s[idx]!;
    }

    const { mae, errors } = computeMAE(series, fitted);
    const forecasted = Array.from({ length: horizon }, (_, i) => {
        const idx = (series.length + i) % seasonLength;
        return Math.max(0, l + (i + 1) * t + s[idx]!);
    });
    return { forecasted, mae, errors };
}

function runETS(series: number[], horizon: number, seasonLength = 12): EngineResult {
    const grid = [0.1, 0.2, 0.3, 0.5, 0.7, 0.9];
    let best: EngineResult | null = null;
    let bestMae = Infinity;

    if (series.length < seasonLength) {
        for (const alpha of grid) {
            for (const beta of grid) {
                const candidate = runHoltLinear(series, horizon, alpha, beta);
                if (candidate.mae < bestMae) {
                    bestMae = candidate.mae;
                    best = candidate;
                }
            }
        }
    } else {
        for (const alpha of grid) {
            for (const beta of grid) {
                for (const gamma of grid) {
                    const candidate = runHoltWintersAdditive(series, horizon, seasonLength, alpha, beta, gamma);
                    if (candidate.mae < bestMae) {
                        bestMae = candidate.mae;
                        best = candidate;
                    }
                }
            }
        }
    }

    return best ?? { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
}

function runTheta(series: number[], horizon: number, alpha = 0.2): EngineResult {
    const n = series.length;
    if (n === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    if (n === 1) return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

    const { slope, intercept } = linearRegression(series);
    const trendLine = series.map((_, i) => intercept + slope * (i + 1));
    const theta2 = series.map((y, i) => 2 * y - trendLine[i]!);

    let level = theta2[0]!;
    const fittedTheta2: number[] = [level];
    for (let i = 1; i < n; i++) {
        fittedTheta2.push(level);
        level = alpha * theta2[i]! + (1 - alpha) * level;
    }
    const { mae, errors } = computeMAE(theta2, fittedTheta2);

    const forecasted = Array.from({ length: horizon }, (_, i) => {
        const trendVal = intercept + slope * (n + i + 1);
        const theta2Val = level;
        return Math.max(0, (trendVal + theta2Val) / 2);
    });

    return { forecasted, mae, errors };
}

export type ForecastModelKey =
    | "SIMPLE_MOVING_AVERAGE"
    | "MA3"
    | "WEIGHTED_MOVING_AVERAGE"
    | "EXPONENTIAL_SMOOTHING"
    | "HOLT_WINTERS"
    | "LINEAR_REGRESSION"
    | "ETS"
    | "THETA"
    | "AUTO";

export type ForecastAccuracyMetric = "MAE" | "MAPE";
export type ForecastMetricMode = "LEGACY" | "ROLLING";

export type ForecastEngineOptions = {
    selectionMetric: ForecastAccuracyMetric;
    mapeThreshold: number | null;
    metricMode?: ForecastMetricMode;
};

type ConcreteForecastModel = Exclude<ForecastModelKey, "AUTO">;

export type ForecastEngineResult = EngineResult & {
    modelActuallyUsed: ConcreteForecastModel;
    mape: number | null;
};

const CONCRETE_MODELS = [
    "SIMPLE_MOVING_AVERAGE",
    "MA3",
    "WEIGHTED_MOVING_AVERAGE",
    "EXPONENTIAL_SMOOTHING",
    "HOLT_WINTERS",
    "LINEAR_REGRESSION",
    "ETS",
    "THETA",
] as const satisfies readonly ConcreteForecastModel[];

const runConcreteModel = (
    model: ConcreteForecastModel,
    history: number[],
    horizon: number,
): EngineResult => {
    switch (model) {
        case "SIMPLE_MOVING_AVERAGE":
            return runSMA(history, horizon);
        case "MA3":
            return runMA3(history, horizon);
        case "WEIGHTED_MOVING_AVERAGE":
            return runWMA(history, horizon);
        case "EXPONENTIAL_SMOOTHING":
            return runHoltLinear(history, horizon);
        case "HOLT_WINTERS":
            return runHoltWintersAdditive(history, horizon);
        case "ETS":
            return runETS(history, horizon);
        case "THETA":
            return runTheta(history, horizon);
        case "LINEAR_REGRESSION":
            return runLinearRegression(history, horizon);
    }
};

const rollingMetrics = (
    model: ConcreteForecastModel,
    history: number[],
): { mae: number; mape: number | null; errors: number[] } => {
    if (history.length < 2) return { mae: 0, mape: null, errors: [] };

    const errors: number[] = [];
    const percentageErrors: number[] = [];
    for (let index = 1; index < history.length; index++) {
        const actual = history[index]!;
        const predicted = runConcreteModel(model, history.slice(0, index), 1).forecasted[0] ?? 0;
        const absoluteError = Math.abs(actual - predicted);
        if (!Number.isFinite(absoluteError)) continue;
        errors.push(absoluteError);
        if (actual !== 0) percentageErrors.push((absoluteError / Math.abs(actual)) * 100);
    }

    const mae = errors.length === 0
        ? 0
        : errors.reduce((sum, error) => sum + error, 0) / errors.length;
    const mape = percentageErrors.length === 0
        ? null
        : percentageErrors.reduce((sum, error) => sum + error, 0) / percentageErrors.length;
    return { mae, mape, errors };
};

const executeConcreteModel = (
    model: ConcreteForecastModel,
    history: number[],
    horizon: number,
    metricMode: ForecastMetricMode,
): ForecastEngineResult => {
    const projection = runConcreteModel(model, history, horizon);
    if (metricMode === "LEGACY") {
        return {
            forecasted: projection.forecasted,
            modelActuallyUsed: model,
            mae: projection.mae,
            mape: rollingMetrics(model, history).mape,
            errors: projection.errors,
        };
    }

    const metrics = rollingMetrics(model, history);
    return {
        forecasted: projection.forecasted,
        modelActuallyUsed: model,
        mae: metrics.mae,
        mape: metrics.mape,
        errors: metrics.errors,
    };
};

const heuristicModel = (history: number[]): ConcreteForecastModel => {
    const nonZeroCount = history.filter((value) => value > 0).length;
    if (nonZeroCount >= 12) return "ETS";
    if (nonZeroCount >= 6) return "THETA";
    if (nonZeroCount >= 3) return "WEIGHTED_MOVING_AVERAGE";
    return "LINEAR_REGRESSION";
};

const finiteScore = (
    result: ForecastEngineResult,
    metric: ForecastAccuracyMetric,
): number | null => {
    const score = metric === "MAE" ? result.mae : result.mape;
    return score !== null && Number.isFinite(score) ? score : null;
};

export function runForecastEngine(
    model: ForecastModelKey,
    history: number[],
    horizon: number,
    options: ForecastEngineOptions = { selectionMetric: "MAE", mapeThreshold: null },
): ForecastEngineResult {
    const metricMode = options.metricMode ?? "LEGACY";
    if (model !== "AUTO") return executeConcreteModel(model, history, horizon, metricMode);
    if (metricMode === "LEGACY") return executeConcreteModel(heuristicModel(history), history, horizon, metricMode);

    const candidates = CONCRETE_MODELS.map((candidate) =>
        executeConcreteModel(candidate, history, horizon, metricMode),
    );
    const scored = candidates.filter(
        (candidate) => finiteScore(candidate, options.selectionMetric) !== null,
    );
    if (scored.length === 0) return executeConcreteModel(heuristicModel(history), history, horizon, metricMode);

    const threshold = options.mapeThreshold;
    const eligible = options.selectionMetric === "MAPE" && threshold !== null
        ? scored.filter((candidate) => candidate.mape !== null && candidate.mape <= threshold)
        : scored;
    const pool = eligible.length > 0 ? eligible : scored;
    return pool.reduce((best, candidate) => {
        const bestScore = finiteScore(best, options.selectionMetric)!;
        const candidateScore = finiteScore(candidate, options.selectionMetric)!;
        return candidateScore < bestScore ? candidate : best;
    });
}
