import {
    QCSamplingAqlSchema, type QCSamplingRangeInputDTO, type ResponseQCSamplingIsoMatrixDTO, type ResponseQCSamplingStandardDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import type { FieldPath } from "react-hook-form";
import type { SamplingStandardFormValues } from "./sampling-standard.schema";

type Range = Omit<QCSamplingRangeInputDTO, "lot_min">;

export function rangeStart(first: number, ranges: readonly Range[], index: number): number | null {
    if (index === 0) return first;
    const previousEnd = ranges[index - 1]?.lot_max;
    return previousEnd == null ? null : previousEnd + 1;
}

export function splitRange(ranges: Range[], index: number): Range[] {
    const row = ranges[index]!;
    return [...ranges.slice(0, index), { ...row, lot_max: null }, structuredClone(row), ...ranges.slice(index + 1)];
}

export function removeRange(ranges: Range[], index: number): Range[] {
    if (ranges.length === 1) return ranges;
    const remaining = ranges.filter((_, i) => i !== index);
    if (index === ranges.length - 1) remaining[index - 1] = { ...remaining[index - 1]!, lot_max: null };
    return remaining;
}

type MatrixRange = Pick<ResponseQCSamplingStandardDTO["ranges"][number], "lot_min" | "lot_max"> & {
    cells: ReadonlyArray<Pick<ResponseQCSamplingStandardDTO["ranges"][number]["cells"][number], "level" | "ac" | "sample_size">>;
};

// The form edits the upper bounds; the first lower bound has its own field and the last range stays open.
function formRanges(ranges: readonly MatrixRange[]): Pick<SamplingStandardFormValues, "first_lot_min" | "ranges"> {
    return {
        first_lot_min: ranges[0]?.lot_min ?? 1,
        ranges: ranges.map(({ lot_max, cells }, i) => ({
            lot_max: i === ranges.length - 1 ? null : lot_max,
            cells: cells.map(({ level, ac, sample_size }) => ({ level, ac, sample_size })),
        })),
    };
}

export function samplingStandardFormValues(detail: ResponseQCSamplingStandardDTO): SamplingStandardFormValues {
    const { name, default_level, full_inspection_limit, document_code, revision, basis, notes } = detail;
    return {
        name, default_level, full_inspection_limit, document_code, revision, basis, notes,
        // BR19: a legacy draft has no ISO comparison; its AQL value stays empty until the user refills the matrix.
        aql: detail.iso_based ? QCSamplingAqlSchema.safeParse(detail.aql).data ?? null : null,
        expected_version: detail.version,
        ...formRanges(detail.ranges),
    };
}

// BR6: the ISO cells of the chosen AQL value replace the form matrix, and with it every cell correction.
export function isoMatrixFormRanges(matrix: ResponseQCSamplingIsoMatrixDTO): Pick<SamplingStandardFormValues, "aql" | "first_lot_min" | "ranges"> {
    return { aql: matrix.aql, ...formRanges(matrix.ranges) };
}

export function samplingStandardIssuePath(path: string): FieldPath<SamplingStandardFormValues> | null {
    if (path === "ranges.0.lot_min") return "first_lot_min";
    const derived = /^ranges\.(\d+)\.lot_min$/.exec(path);
    if (derived) return `ranges.${Number(derived[1]) - 1}.lot_max`;
    if (/^(name|default_level|aql|full_inspection_limit|document_code|revision|basis|notes)$/.test(path)
        || /^ranges\.\d+\.(lot_max|cells\.\d+\.(sample_size|ac))$/.test(path)) return path as FieldPath<SamplingStandardFormValues>;
    return null;
}
