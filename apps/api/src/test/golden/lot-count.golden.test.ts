// Golden fixtures for the quantity of a QC lot from its boxes (ADR 0019, rule T13).
// The expected values live in lot-count.json and were computed by hand from the business rules.
// This file only calls the implementation; it never computes an expected value.
import { describe, expect, test } from "bun:test";
import {
    isAboveTolerance, minimumOpenedBoxes, needsSurplusReason, resolveCountBoxLines, summarizeCountBoxes, surplusRemainder, tolerableDeficiency,
    type CountBoxEntry,
} from "@erp/shared/qc/incoming/count-calculation";
import fixture from "./lot-count.json" with { type: "json" };

type Expected = { value: number | boolean; precision?: number };
type Subject =
    | { subject: "summarizeCountBoxes"; inputs: { received_qty: number; entry: CountBoxEntry } }
    | { subject: "minimumOpenedBoxes"; inputs: { total_box_count: number } }
    | { subject: "tolerableDeficiency"; inputs: { box_content_qty: number } }
    | { subject: "surplusRemainder"; inputs: { item: Parameters<typeof surplusRemainder>[0]; surplus_qty: number } };
type GoldenCase = Subject & { id: string; expected: Record<string, Expected>; retired?: { reason: string; approved_on: string } };

const runSubject = (golden: GoldenCase): unknown => {
    switch (golden.subject) {
        case "summarizeCountBoxes": {
            const { entry, received_qty } = golden.inputs;
            const summary = summarizeCountBoxes(resolveCountBoxLines(entry, received_qty), received_qty);
            return {
                ...summary,
                has_average: summary.lines.some((line) => line.average_weight_qty !== null),
                needs_confirmation: isAboveTolerance(summary.counted_qty, received_qty),
            };
        }
        case "minimumOpenedBoxes":
            return { value: minimumOpenedBoxes(golden.inputs.total_box_count) };
        case "tolerableDeficiency":
            return { value: tolerableDeficiency(golden.inputs.box_content_qty) };
        case "surplusRemainder": {
            const remainder = surplusRemainder(golden.inputs.item);
            return { remainder_qty: remainder, needs_reason: needsSurplusReason(golden.inputs.surplus_qty, remainder) };
        }
    }
};

/** Reads a field such as "counted_qty" or "lines.0.remainder_qty" from the result. */
const readField = (result: unknown, path: string): unknown =>
    path.split(".").reduce<unknown>((current, key) =>
        (current === null || typeof current !== "object" ? undefined : (current as Record<string, unknown>)[key]), result);

const activeCases = (fixture.cases as unknown as GoldenCase[]).filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test("holds the approved cases C1 to C26", () => {
        expect([...new Set(activeCases.map((golden) => golden.id.split("-")[0]))]).toEqual(Array.from({ length: 26 }, (_, index) => `C${index + 1}`));
    });

    test.each(activeCases.map((golden) => [golden.id, golden] as const))("%s matches its hand-computed values", (_id, golden) => {
        const result = runSubject(golden);

        for (const [field, expected] of Object.entries(golden.expected)) {
            const actual = readField(result, field);
            if (typeof expected.value === "boolean") {
                expect({ field, actual }).toEqual({ field, actual: expected.value });
                continue;
            }
            if (typeof actual !== "number") throw new Error(`${golden.id}: ${field} is not a number`);
            expect(actual).toBeCloseTo(expected.value, expected.precision ?? 6);
        }
    });
});
