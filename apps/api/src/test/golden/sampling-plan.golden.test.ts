// Golden fixtures for the QC sampling plan of one lot (ADR 0019, rule T13; plan
// 2026-12-04-qc-sampling-standard → T10.6). The expected values live in sampling-plan.json; each one is a
// literal of an approved AC row. This file builds the input version from the template and the case
// inputs, calls the calculation, and compares. It never computes an expected value.
import { describe, expect, test } from "bun:test";
import { QCInspectionLevel, type QCInspectionLevelDTO } from "@erp/shared/enums";
import type { QCSamplingPlanLiveDTO } from "@erp/shared/qc/incoming/incoming.schema";
import fixture from "./sampling-plan.json" with { type: "json" };
import {
    computeSamplingPlan,
    type SamplingPlanLot,
    type SamplingPlanStandard,
} from "../../modules/application/qc/internal/sampling-plan.calc.utils.js";
import { SAMPLING_TEMPLATE } from "../../modules/application/qc/internal/sampling-template.shared.js";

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

const isLevel = (value: unknown): value is QCInspectionLevelDTO => QCInspectionLevel.some((level) => level === value);

const text = (inputs: Record<string, unknown>, key: string): string => {
    const value = inputs[key];
    if (typeof value !== "string") throw new Error(`input ${key} is not a text`);
    return value;
};

const num = (inputs: Record<string, unknown>, key: string): number => {
    const value = inputs[key];
    if (typeof value !== "number") throw new Error(`input ${key} is not a number`);
    return value;
};

const level = (inputs: Record<string, unknown>, key: string): QCInspectionLevelDTO => {
    const value = inputs[key];
    if (!isLevel(value)) throw new Error(`input ${key} is not an inspection level`);
    return value;
};

const lotOf = (inputs: Record<string, unknown>): SamplingPlanLot => {
    const value = inputs.lot;
    if (!isRecord(value)) throw new Error("input lot is not an object");
    const unit = value.unit;
    if (unit !== null && typeof unit !== "string") throw new Error("input lot.unit is not a text or null");
    if (typeof value.is_counted !== "boolean") throw new Error("input lot.is_counted is not a boolean");
    return { unit, quantity: text(value, "quantity"), is_counted: value.is_counted };
};

/** Version 1 of the set: the template matrix with the version_1 values of the JSON file. */
const versionOne = (): SamplingPlanStandard => {
    const values: Record<string, unknown> = fixture.version_1;
    return {
        slug: text(values, "slug"),
        version_number: num(values, "version_number"),
        document_code: text(values, "document_code"),
        revision: text(values, "revision"),
        default_level: level(values, "default_level"),
        full_inspection_limit: num(values, "full_inspection_limit"),
        ranges: SAMPLING_TEMPLATE.ranges,
    };
};

/** The active version of a case: null, or version 1 with the limit and the one cell that the case replaces. */
const standardOf = (inputs: Record<string, unknown>): SamplingPlanStandard | null => {
    if (inputs.standard === null) return null;
    if (inputs.standard !== "version_1") throw new Error("input standard is neither version_1 nor null");
    const version = versionOne();
    const limit = inputs.full_inspection_limit === undefined ? version.full_inspection_limit : num(inputs, "full_inspection_limit");
    const cell = inputs.cell;
    if (cell === undefined) return { ...version, full_inspection_limit: limit };
    if (!isRecord(cell)) throw new Error("input cell is not an object");
    const lotMin = num(cell, "lot_min");
    const cellLevel = level(cell, "level");
    if (!version.ranges.some((range) => range.lot_min === lotMin)) throw new Error(`input cell names no range from ${lotMin}`);
    return {
        ...version,
        full_inspection_limit: limit,
        ranges: version.ranges.map((range) => range.lot_min !== lotMin ? range : {
            ...range,
            cells: range.cells.map((current) => current.level !== cellLevel ? current : {
                level: cellLevel,
                sample_size: num(cell, "sample_size"),
                ac: num(cell, "ac"),
            }),
        }),
    };
};

/** The plan as flat fields and keyed flags, so an expected "reason.UNIT_NOT_PCS" reads true only for that reason. */
const project = (plan: QCSamplingPlanLiveDTO): Record<string, unknown> => {
    if (plan.state === "NOT_APPLICABLE") {
        return {
            state: { [plan.state]: true },
            reason: { [plan.reason]: true },
            ...(plan.reason === "UNIT_NOT_PCS" && { unit: { [plan.unit]: true }, unit_is_empty: plan.unit === "" }),
        };
    }
    return {
        state: { [plan.state]: true },
        level: { [plan.level]: true },
        lot_min: plan.lot_min,
        lot_max: plan.lot_max ?? undefined,
        lot_max_is_open: plan.lot_max === null,
        lot_qty: plan.lot_qty,
        is_provisional: plan.is_provisional,
        cell_sample_size: plan.cell_sample_size,
        cell_ac: plan.cell_ac,
        sample_size: plan.sample_size,
        ac: plan.ac,
        re: plan.re,
        is_full_inspection: plan.full_inspection !== null,
        full_inspection: plan.full_inspection === null ? {} : { [plan.full_inspection]: true },
    };
};

const runSubject = (golden: GoldenCase): Record<string, unknown> => {
    switch (golden.subject) {
        case "computeSamplingPlan":
            return project(computeSamplingPlan(lotOf(golden.inputs), standardOf(golden.inputs)));
        default:
            throw new Error(`unknown subject ${golden.subject}`);
    }
};

/** Reads a field such as "sample_size" or "reason.UNIT_NOT_PCS" from the projection. */
const readField = (result: Record<string, unknown>, path: string): unknown =>
    path.split(".").reduce<unknown>((current, key) => (isRecord(current) ? current[key] : undefined), result);

const activeCases = (fixture.cases as unknown as GoldenCase[]).filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test("the set holds the cases G1 to G18 of the approved table", () => {
        expect(activeCases.map((golden) => golden.id)).toEqual(Array.from({ length: 18 }, (_, index) => `G${index + 1}`));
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
                if (expected.precision === 0) {
                    expect({ field, actual }).toEqual({ field, actual: expected.value });
                    continue;
                }
                expect(actual).toBeCloseTo(expected.value, expected.precision ?? DEFAULT_PRECISION);
            }
        },
    );
});
