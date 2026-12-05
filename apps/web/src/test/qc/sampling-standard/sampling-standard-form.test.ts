import { expect, it } from "vitest";
import { QCInspectionLevel } from "@erp/shared";
import { RequestQCSamplingStandardSaveSchema } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { removeRange, splitRange, rangeStart } from "@/features/qc/sampling-standard/sampling-standard-form";
import { toSamplingStandardRequest, SamplingStandardFormSchema } from "@/features/qc/sampling-standard/sampling-standard.schema";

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
    first_lot_min: 2, ranges: rows, expected_version: 3, default_level: "III" as const,
    effective_from: "2026-12-05", notes: "", aql: 2.5, full_inspection_limit: 3,
    document_code: "", revision: "", basis: "ISO 2859",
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
    const issues = SamplingStandardFormSchema.safeParse(invalid).error?.issues;
    expect(issues?.map(issue => issue.path)).toEqual(expect.arrayContaining([
        ["full_inspection_limit"], ["ranges", 0, "cells", 0, "ac"],
    ]));
});
