// Golden fixtures for the Forecast RM model switch margin (ADR 0019, rule T13).
// The expected values live in model-switch-margin.json and were computed by hand from the
// business rules (plan 2026-11-30-forecast-model-switch-margin → Golden cases). This file only
// calls the implementation; it never computes an expected value.
import { describe, expect, test } from "bun:test";
import fixture from "./model-switch-margin.json" with { type: "json" };
import {
    CONCRETE_MODELS,
    pickAutoModel,
    windowMape,
    type ConcreteForecastModel,
    type ForecastModelScores,
    type ForecastOneStepPoint,
} from "../../lib/planning/forecast.engine.js";

type Expected = { value: number | boolean; precision?: number };
type GoldenCase = {
    id: string;
    subject: string;
    inputs: Record<string, unknown>;
    expected: Record<string, Expected>;
    retired?: { reason: string; approved_on: string };
};

const DEFAULT_PRECISION = 6;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isConcreteModel = (value: unknown): value is ConcreteForecastModel =>
    CONCRETE_MODELS.some((model) => model === value);

const num = (inputs: Record<string, unknown>, key: string): number => {
    const value = inputs[key];
    if (typeof value !== "number") throw new Error(`input ${key} is not a number`);
    return value;
};

const numOrNull = (inputs: Record<string, unknown>, key: string): number | null =>
    inputs[key] === null ? null : num(inputs, key);

const modelOrNull = (inputs: Record<string, unknown>, key: string): ConcreteForecastModel | null => {
    const value = inputs[key];
    if (value === null) return null;
    if (!isConcreteModel(value)) throw new Error(`input ${key} is not a concrete model`);
    return value;
};

const scores = (inputs: Record<string, unknown>): ForecastModelScores => {
    const value = inputs.scores;
    if (!isRecord(value)) throw new Error("input scores is not an object");
    const result: ForecastModelScores = {};
    for (const [model, mape] of Object.entries(value)) {
        if (!isConcreteModel(model)) throw new Error(`score key ${model} is not a concrete model`);
        if (mape !== null && typeof mape !== "number") throw new Error(`score ${model} is not a number or null`);
        result[model] = mape;
    }
    return result;
};

/** Engine history for the BR12 fallback; a case without it passes an empty history. */
const engineHistory = (inputs: Record<string, unknown>): number[] => {
    const value = inputs.engineHistory;
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every((item) => typeof item === "number")) {
        throw new Error("input engineHistory is not a number array");
    }
    return value;
};

const points = (inputs: Record<string, unknown>): ForecastOneStepPoint[] => {
    const value = inputs.points;
    if (!Array.isArray(value)) throw new Error("input points is not an array");
    return value.map((point, index) => {
        if (!isRecord(point)) throw new Error(`point ${index} is not an object`);
        return { actual: num(point, "actual"), forecast: num(point, "forecast") };
    });
};

const runSubject = (golden: GoldenCase): unknown => {
    const inputs = golden.inputs;
    switch (golden.subject) {
        case "pickAutoModel": {
            const decision = pickAutoModel({
                scores: scores(inputs),
                previousModel: modelOrNull(inputs, "previousModel"),
                margin: num(inputs, "margin"),
                threshold: numOrNull(inputs, "threshold"),
                history: engineHistory(inputs),
            });
            // Keyed flags, so an expected "chosen.ETS" reads true only when ETS is the chosen model.
            return {
                chosen: { [decision.chosenModel]: true },
                reason: { [decision.reason]: true },
                previousMape: decision.previousMape,
                bestMape: decision.bestMape,
                chosenMape: decision.chosenMape,
            };
        }
        case "windowMape":
            return { mape: windowMape(points(inputs), num(inputs, "windowPoints")) };
        default:
            throw new Error(`unknown subject ${golden.subject}`);
    }
};

/** Reads a field such as "previousMape" or "chosen.ETS" from the result. */
const readField = (result: unknown, path: string): unknown =>
    path.split(".").reduce<unknown>((current, key) => {
        if (!isRecord(current)) return undefined;
        return current[key];
    }, result);

const activeCases = (fixture.cases as unknown as GoldenCase[]).filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test.each(activeCases.map((golden) => [golden.id, golden] as const))(
        "%s matches its hand-computed values",
        (_id, golden) => {
            const result = runSubject(golden);

            for (const [field, expected] of Object.entries(golden.expected)) {
                const actual = readField(result, field);
                if (typeof expected.value === "boolean") {
                    expect({ field, actual }).toEqual({ field, actual: expected.value });
                    continue;
                }
                if (typeof actual !== "number") throw new Error(`${golden.id}: ${field} is not a number`);
                expect(actual).toBeCloseTo(expected.value, expected.precision ?? DEFAULT_PRECISION);
            }
        },
    );
});
