// Golden fixtures for the Forecast FG MODEL safety stock (ADR 0019, rule T13).
// The expected values live in model-safety-stock.json and were computed by hand from the
// business rules. This file only calls the implementation; it never computes an expected value.
import { describe, expect, test } from "bun:test";
import fixture from "./model-safety-stock.json" with { type: "json" };
import {
    resolveFinalForecast,
    resolveModelSafetyStock,
} from "../../lib/planning/forecast.formula.utils.js";
import { allocateStock } from "../../lib/planning/forecast.stock-allocation.utils.js";

type Expected = { value: number | boolean; precision?: number };
type GoldenCase = {
    id: string;
    subject: string;
    inputs: Record<string, unknown>;
    expected: Record<string, Expected>;
    retired?: { reason: string; approved_on: string };
};

const DEFAULT_PRECISION = 6;

const num = (inputs: Record<string, unknown>, key: string): number => {
    const value = inputs[key];
    if (typeof value !== "number") throw new Error(`input ${key} is not a number`);
    return value;
};

const numOrNull = (inputs: Record<string, unknown>, key: string): number | null =>
    inputs[key] === null ? null : num(inputs, key);

const bool = (inputs: Record<string, unknown>, key: string): boolean => {
    const value = inputs[key];
    if (typeof value !== "boolean") throw new Error(`input ${key} is not a boolean`);
    return value;
};

const runSubject = (golden: GoldenCase): unknown => {
    const inputs = golden.inputs;
    switch (golden.subject) {
        case "resolveModelSafetyStock":
            return resolveModelSafetyStock({
                engineMae: num(inputs, "engineMae"),
                firstForecast: num(inputs, "firstForecast"),
                lastActual: num(inputs, "lastActual"),
                zValue: numOrNull(inputs, "zValue"),
                leadTimeDays: numOrNull(inputs, "leadTimeDays"),
                useLeadTime: bool(inputs, "useLeadTime"),
            });
        case "resolveFinalForecast":
            return {
                value: resolveFinalForecast(
                    bool(inputs, "isActionable"),
                    num(inputs, "baseForecast"),
                    num(inputs, "safetyRatio"),
                    num(inputs, "addSafetyRatio"),
                    num(inputs, "manualRatio"),
                ),
            };
        case "allocateStock": {
            const gross = inputs.gross;
            if (!Array.isArray(gross) || !gross.every((value) => typeof value === "number")) {
                throw new Error("input gross is not a number array");
            }
            return allocateStock(gross, num(inputs, "openingStock"), []);
        }
        default:
            throw new Error(`unknown subject ${golden.subject}`);
    }
};

/** Reads a field such as "safetyStockQuantity" or "final.0" from the result. */
const readField = (result: unknown, path: string): unknown =>
    path.split(".").reduce<unknown>((current, key) => {
        if (current === null || typeof current !== "object") return undefined;
        return (current as Record<string, unknown>)[key];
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
