/**
 * Pure-math forecasting engine. No Prisma import (D1) — the caller
 * (forecast.service.ts) supplies plain number[] history and consumes plain
 * number[] projections.
 */
import type { ForecastModelDecisionReasonDTO } from "@erp/shared/enums";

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
    /** Scores every model on its last N one-step points only; MAPE is rounded to 2 decimals (BR2, BR13). */
    scoringWindow?: number;
    /**
     * Auto picks against the previous model by MAPE (BR4–BR8, BR12); `selectionMetric` and
     * `mapeThreshold` do not apply then. A concrete model ignores it.
     */
    incumbent?: ForecastEngineIncumbent;
};

export type ConcreteForecastModel = Exclude<ForecastModelKey, "AUTO">;

export type ForecastEngineResult = EngineResult & {
    modelActuallyUsed: ConcreteForecastModel;
    mape: number | null;
    /** Set only for Auto with an incumbent. */
    decision?: ForecastModelDecision;
};

/** One backtest point: the one-step forecast of a month from all earlier months (BR2). */
export type ForecastOneStepPoint = { actual: number; forecast: number };

/** MAPE per candidate model; a missing or null score means the model has no MAPE. */
export type ForecastModelScores = Partial<Record<ConcreteForecastModel, number | null>>;

export type ForecastAutoPickReason = Exclude<ForecastModelDecisionReasonDTO, "MANUAL">;

/** The Auto pick of one RM. Every MAPE is rounded to 2 decimals (BR13). */
export type ForecastModelDecision = {
    previousModel: ConcreteForecastModel | null;
    previousMape: number | null;
    bestModel: ConcreteForecastModel | null;
    bestMape: number | null;
    chosenModel: ConcreteForecastModel;
    chosenMape: number | null;
    reason: ForecastAutoPickReason;
};

export type ForecastEngineIncumbent = {
    /** The previous model of the RM (BR3), or null without one. */
    previousModel: ConcreteForecastModel | null;
    /** Percentage points of MAPE (BR6); 0 turns the margin rule off (BR8). */
    margin: number;
    /** MAPE guard of the previous model (BR5); null turns the guard off. */
    threshold: number | null;
};

/** Candidate order of Auto; a MAPE tie keeps the earlier candidate. */
export const CONCRETE_MODELS = [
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

/** Point k forecasts month k from months 1 to k−1; the first month has no point (BR2). */
const oneStepPoints = (model: ConcreteForecastModel, history: number[]): ForecastOneStepPoint[] => {
    const points: ForecastOneStepPoint[] = [];
    for (let index = 1; index < history.length; index++) {
        const actual = history[index]!;
        const forecast = runConcreteModel(model, history.slice(0, index), 1).forecasted[0] ?? 0;
        if (!Number.isFinite(Math.abs(actual - forecast))) continue;
        points.push({ actual, forecast });
    }
    return points;
};

const lastPoints = (points: readonly ForecastOneStepPoint[], windowPoints: number): readonly ForecastOneStepPoint[] =>
    points.slice(Math.max(0, points.length - windowPoints));

/** Mean APE in percent; a point with actual 0 has no APE. */
const meanApe = (points: readonly ForecastOneStepPoint[]): number | null => {
    const percentageErrors = points
        .filter((point) => point.actual !== 0)
        .map((point) => (Math.abs(point.actual - point.forecast) / Math.abs(point.actual)) * 100);
    return percentageErrors.length === 0
        ? null
        : percentageErrors.reduce((sum, error) => sum + error, 0) / percentageErrors.length;
};

/** Whole hundredths; toPrecision(12) drops float noise such as 1000.4999999999995 first. */
const toHundredths = (value: number): number => Math.round(Number((value * 100).toPrecision(12)));

/** Rounds a non-negative MAPE to 2 decimals, half away from zero (BR13). */
const roundMape = (value: number): number => toHundredths(value) / 100;

/**
 * MAPE of the last `windowPoints` one-step points, rounded to 2 decimals (BR2, BR13).
 * A point with actual 0 stays in the window without an APE. Null when no kept point has an APE.
 */
export function windowMape(points: readonly ForecastOneStepPoint[], windowPoints: number): number | null {
    const mape = meanApe(lastPoints(points, windowPoints));
    return mape === null ? null : roundMape(mape);
}

/** Without `windowPoints`, every point counts and MAPE is not rounded (the current behavior). */
const rollingMetrics = (
    model: ConcreteForecastModel,
    history: number[],
    windowPoints?: number,
): { mae: number; mape: number | null; errors: number[] } => {
    if (history.length < 2) return { mae: 0, mape: null, errors: [] };

    const allPoints = oneStepPoints(model, history);
    const points = windowPoints === undefined ? allPoints : lastPoints(allPoints, windowPoints);
    const errors = points.map((point) => Math.abs(point.actual - point.forecast));
    const mae = errors.length === 0
        ? 0
        : errors.reduce((sum, error) => sum + error, 0) / errors.length;
    const mape = windowPoints === undefined ? meanApe(points) : windowMape(allPoints, windowPoints);
    return { mae, mape, errors };
};

const executeConcreteModel = (
    model: ConcreteForecastModel,
    history: number[],
    horizon: number,
    metricMode: ForecastMetricMode,
    windowPoints?: number,
): ForecastEngineResult => {
    const projection = runConcreteModel(model, history, horizon);
    const metrics = rollingMetrics(model, history, windowPoints);
    if (metricMode === "LEGACY") {
        return {
            forecasted: projection.forecasted,
            modelActuallyUsed: model,
            mae: projection.mae,
            mape: metrics.mape,
            errors: projection.errors,
        };
    }

    return {
        forecasted: projection.forecasted,
        modelActuallyUsed: model,
        mae: metrics.mae,
        mape: metrics.mape,
        errors: metrics.errors,
    };
};

const heuristicModel = (history: readonly number[]): ConcreteForecastModel => {
    const nonZeroCount = history.filter((value) => value > 0).length;
    if (nonZeroCount >= 12) return "ETS";
    if (nonZeroCount >= 6) return "THETA";
    if (nonZeroCount >= 3) return "WEIGHTED_MOVING_AVERAGE";
    return "LINEAR_REGRESSION";
};

export type PickAutoModelInput = ForecastEngineIncumbent & {
    scores: ForecastModelScores;
    /** Engine history; only the fallback without any MAPE reads it (BR12). */
    history: readonly number[];
};

/**
 * Auto pick of the RM mode (`flow.md` → Auto pick). Compares MAPE values rounded to
 * 2 decimals, in whole hundredths (BR13); the lowest MAPE keeps candidate order on ties.
 */
export function pickAutoModel({
    scores,
    previousModel,
    margin,
    threshold,
    history,
}: PickAutoModelInput): ForecastModelDecision {
    const rounded = CONCRETE_MODELS.flatMap((model) => {
        const mape = scores[model];
        return mape === null || mape === undefined || !Number.isFinite(mape)
            ? []
            : [{ model, mape: roundMape(mape) }];
    });
    const previous = previousModel === null ? undefined : rounded.find((score) => score.model === previousModel);
    const best = rounded.reduce<(typeof rounded)[number] | undefined>(
        (lowest, score) => (lowest === undefined || score.mape < lowest.mape ? score : lowest),
        undefined,
    );

    if (best === undefined) {
        return {
            previousModel,
            previousMape: null,
            bestModel: null,
            bestMape: null,
            chosenModel: heuristicModel(history),
            chosenMape: null,
            reason: "NO_MAPE",
        };
    }

    const decide = (chosen: (typeof rounded)[number], reason: ForecastAutoPickReason): ForecastModelDecision => ({
        previousModel,
        previousMape: previous?.mape ?? null,
        bestModel: best.model,
        bestMape: best.mape,
        chosenModel: chosen.model,
        chosenMape: chosen.mape,
        reason,
    });

    if (toHundredths(margin) === 0) return decide(best, "MARGIN_OFF");
    if (previous === undefined) return decide(best, "NEW");
    if (threshold !== null && toHundredths(previous.mape) > toHundredths(threshold)) return decide(best, "THRESHOLD");
    if (toHundredths(previous.mape) - toHundredths(best.mape) > toHundredths(margin)) return decide(best, "MARGIN");
    return decide(previous, "KEPT");
}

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
    const windowPoints = options.scoringWindow;
    if (model !== "AUTO") return executeConcreteModel(model, history, horizon, metricMode, windowPoints);

    if (options.incumbent !== undefined) {
        const candidates = CONCRETE_MODELS.map((candidate) =>
            executeConcreteModel(candidate, history, horizon, metricMode, windowPoints),
        );
        const scores: ForecastModelScores = {};
        for (const candidate of candidates) scores[candidate.modelActuallyUsed] = candidate.mape;
        const decision = pickAutoModel({ ...options.incumbent, scores, history });
        const chosen = candidates.find((candidate) => candidate.modelActuallyUsed === decision.chosenModel)
            ?? executeConcreteModel(decision.chosenModel, history, horizon, metricMode, windowPoints);
        return { ...chosen, decision };
    }

    if (metricMode === "LEGACY") {
        return executeConcreteModel(heuristicModel(history), history, horizon, metricMode, windowPoints);
    }

    const candidates = CONCRETE_MODELS.map((candidate) =>
        executeConcreteModel(candidate, history, horizon, metricMode, windowPoints),
    );
    const scored = candidates.filter(
        (candidate) => finiteScore(candidate, options.selectionMetric) !== null,
    );
    if (scored.length === 0) {
        return executeConcreteModel(heuristicModel(history), history, horizon, metricMode, windowPoints);
    }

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
