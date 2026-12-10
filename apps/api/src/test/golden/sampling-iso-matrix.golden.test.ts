// Golden fixtures for the ISO matrix of the sampling standard (ADR 0019, rule T13; plan
// 2026-12-09-qc-sampling-standard-simplify → T8, N3). The expected values live in sampling-iso-matrix.json; each one
// is read by hand from MIL-STD-105E Table I and Table II-A. This file calls the calculation and compares. It never
// computes an expected value.
import { describe, expect, test } from "bun:test";
import { QCSamplingAqlSchema } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import fixture from "./sampling-iso-matrix.json" with { type: "json" };
import { samplingIsoMatrix, type SamplingIsoRange } from "../../modules/application/qc/internal/sampling-iso.shared.js";

type Expected = { value: number | boolean; precision?: number };
type GoldenCase = {
    id: string;
    subject: string;
    inputs: Record<string, unknown>;
    expected: Record<string, Expected>;
    retired?: { reason: string; approved_on: string };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** The matrix as fields keyed by lot_min and level, so "3201.III.sample_size" reads one cell. */
const project = (ranges: readonly SamplingIsoRange[]): Record<string, unknown> => {
    const result: Record<string, unknown> = {
        range_count: ranges.length,
        cell_count: ranges.reduce((count, range) => count + range.cells.length, 0),
    };
    for (const range of ranges) {
        result[String(range.lot_min)] = {
            lot_max: range.lot_max ?? undefined,
            lot_max_is_open: range.lot_max === null,
            ...Object.fromEntries(range.cells.map((cell) => [cell.level, { sample_size: cell.sample_size, ac: cell.ac }])),
        };
    }
    return result;
};

const runSubject = (golden: GoldenCase): Record<string, unknown> => {
    switch (golden.subject) {
        case "samplingIsoMatrix":
            return project(samplingIsoMatrix(QCSamplingAqlSchema.parse(golden.inputs.aql)));
        default:
            throw new Error(`unknown subject ${golden.subject}`);
    }
};

/** Reads a field such as "91.II.sample_size" or "500001.lot_max_is_open" from the projection. */
const readField = (result: Record<string, unknown>, path: string): unknown =>
    path.split(".").reduce<unknown>((current, key) => (isRecord(current) ? current[key] : undefined), result);

const activeCases = (fixture.cases as unknown as GoldenCase[]).filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test("the set holds the cases I1 to I7 of the approved values", () => {
        expect(activeCases.map((golden) => golden.id)).toEqual(Array.from({ length: 7 }, (_, index) => `I${index + 1}`));
    });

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
                // n unit, Ac, and lot bounds are whole numbers: the set compares them exactly.
                if (expected.precision !== 0) throw new Error(`${golden.id}: ${field} needs precision 0`);
                expect({ field, actual }).toEqual({ field, actual: expected.value });
            }
        },
    );
});
