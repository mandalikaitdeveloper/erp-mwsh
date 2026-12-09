import { expect, it } from "vitest";
import { QCInspectionLevel } from "@erp/shared";
import {
    RequestQCSamplingStandardSaveSchema, ResponseQCSamplingIsoMatrixSchema, ResponseQCSamplingStandardSchema,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import {
    isoMatrixFormRanges, removeRange, samplingStandardFormValues, samplingStandardIssuePath, splitRange, rangeStart,
} from "@/features/qc/sampling-standard/sampling-standard-form";
import {
    AQL_REFILL_MESSAGE, toSamplingStandardRequest, SamplingStandardFormSchema,
} from "@/features/qc/sampling-standard/sampling-standard.schema";

const cells = QCInspectionLevel.map(level => ({ level, ac: 1, sample_size: 5 }));
const rows = [8, 15, null].map(lot_max => ({ lot_max, cells }));

it.each([
    ["last", 2, [[2, 8], [9, null]]],
    ["first", 0, [[2, 15], [16, null]]],
    ["middle", 1, [[2, 8], [9, null]]],
] as const)("T22.1 removes the %s range", (_, index, bounds) => {
    const remaining = removeRange(rows, index);
    expect(remaining.map((row, i) => [rangeStart(2, remaining, i), row.lot_max])).toEqual(bounds);
});
it("T22.2 keeps the split row cells and clears its upper bound", () => {
    expect(splitRange(rows, 1)[1]).toEqual({ lot_max: null, cells });
});
it("T22.2 inserts the old upper bound with an independent copy of the cells", () => {
    const result = splitRange(rows, 1);
    expect(result[2]).toEqual(rows[1]);
    expect(result[2]!.cells[0]).not.toBe(result[1]!.cells[0]);
});
it("T22.2 derives the next start from the edited upper bound", () => {
    const result = splitRange(rows, 1);
    result[1]!.lot_max = 10;
    expect(result.map((_, i) => rangeStart(2, result, i))).toEqual([2, 9, 11, 16]);
});
const values = {
    first_lot_min: 2, ranges: rows, expected_version: 3, default_level: "III" as const, name: "Umum AQL 2,5",
    notes: "", aql: 2.5 as const, full_inspection_limit: 3, document_code: "", revision: "", basis: "ISO 2859",
};
it("T22.3 converts edit fields into the complete numeric request accepted by the contract", () => {
    const body = toSamplingStandardRequest(values);
    const { first_lot_min: _start, ...rest } = values;
    expect(body).toEqual({ ...rest, ranges: rows.map((row, i) => ({ ...row, lot_min: [2, 9, 16][i] })) });
    const request = { ...body, idempotency_key: "9ee04149-0a65-4259-a03b-8fb49d063727" };
    expect(RequestQCSamplingStandardSaveSchema.parse(request)).toEqual(request);
});
it("T22.3 inherits the shared save bounds and cell refinements", () => {
    const invalid = structuredClone(values);
    invalid.ranges[0]!.cells[0]!.ac = 5;
    invalid.full_inspection_limit = 1_000_001;
    invalid.name = " ";
    const issues = SamplingStandardFormSchema.safeParse(invalid).error?.issues;
    expect(issues?.map(issue => issue.path)).toEqual(expect.arrayContaining([
        ["name"], ["full_inspection_limit"], ["ranges", 0, "cells", 0, "ac"],
    ]));
});

const cell = (level: string, sample_size: number, ac: number, iso: boolean) => ({
    level, sample_size, ac, re: ac + 1,
    iso_sample_size: iso ? sample_size : null, iso_ac: iso ? ac : null, is_corrected: iso ? false : null,
});
const wire = (iso_based: boolean, aql: number) => ResponseQCSamplingStandardSchema.parse({
    slug: "draft-1", name: "Draft", status: "DRAFT", is_default: false, iso_based, version_number: null, version: 7,
    document_code: "IK.QC.01.01", revision: "00", basis: "ISO 2859-1", aql, default_level: "II", full_inspection_limit: 0,
    effective_from: "2026-12-09", notes: "", created_by: "qc@example.test", created_at: "2026-12-09T00:00:00Z",
    published_by: null, published_at: null,
    ranges: [
        { lot_min: 2, lot_max: 8, cells: QCInspectionLevel.map(level => cell(level, 2, 0, iso_based)) },
        { lot_min: 9, lot_max: 15, cells: QCInspectionLevel.map(level => cell(level, 3, 0, iso_based)) },
    ],
});

it("T16 an ISO draft opens with its name and AQL value, and without a date field", () => {
    const form = samplingStandardFormValues(wire(true, 1));
    expect(form).toEqual({
        name: "Draft", aql: 1, default_level: "II", full_inspection_limit: 0, document_code: "IK.QC.01.01", revision: "00",
        basis: "ISO 2859-1", notes: "", expected_version: 7, first_lot_min: 2,
        ranges: [
            { lot_max: 8, cells: QCInspectionLevel.map(level => ({ level, sample_size: 2, ac: 0 })) },
            { lot_max: null, cells: QCInspectionLevel.map(level => ({ level, sample_size: 3, ac: 0 })) },
        ],
    });
    expect(SamplingStandardFormSchema.safeParse(form).success).toBe(true);
});

it.each([4, 2])("T16 BR19 a legacy draft with AQL %s opens without an AQL value, and the save asks for a refill", (aql) => {
    const form = samplingStandardFormValues(wire(false, aql));
    expect(form.aql).toBeNull();
    const issues = SamplingStandardFormSchema.safeParse(form).error?.issues;
    expect(issues?.map(({ path, message }) => ({ path, message }))).toEqual([{ path: ["aql"], message: AQL_REFILL_MESSAGE }]);
    expect(AQL_REFILL_MESSAGE).toBe("Pilih Nilai AQL untuk mengisi ulang matriks ISO");
});

it("T16 BR6 the ISO matrix of an AQL value becomes the form ranges; the last range stays open", () => {
    const matrix = ResponseQCSamplingIsoMatrixSchema.parse({
        aql: 1,
        ranges: [
            { lot_min: 2, lot_max: 8, cells: QCInspectionLevel.map(level => ({ level, sample_size: 2, ac: 0, re: 1 })) },
            { lot_min: 500_001, lot_max: null, cells: QCInspectionLevel.map(level => ({ level, sample_size: 1250, ac: 21, re: 22 })) },
        ],
    });
    expect(isoMatrixFormRanges(matrix)).toEqual({
        aql: 1,
        first_lot_min: 2,
        ranges: [
            { lot_max: 8, cells: QCInspectionLevel.map(level => ({ level, sample_size: 2, ac: 0 })) },
            { lot_max: null, cells: QCInspectionLevel.map(level => ({ level, sample_size: 1250, ac: 21 })) },
        ],
    });
});

it.each([
    ["name", "name"], ["aql", "aql"], ["notes", "notes"], ["ranges.0.lot_min", "first_lot_min"], ["ranges.2.lot_min", "ranges.1.lot_max"],
    ["ranges.1.cells.3.ac", "ranges.1.cells.3.ac"], ["effective_from", null], ["is_default", null],
] as const)("T16 a server issue at %s maps to the form field %s", (path, field) => {
    expect(samplingStandardIssuePath(path)).toBe(field);
});
