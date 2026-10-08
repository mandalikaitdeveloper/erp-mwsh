import { createHash } from "node:crypto";
import { BadRequestError } from "../../../../lib/errors.js";
import {
    OutletUploadRowSchema,
    type OutletUploadRowDTO,
    type ResponseOutletUploadInvalidDTO,
} from "./upload.schema.js";

export type ParsedUploadRow = { row_number: number; row: OutletUploadRowDTO };
export type UploadPeriod = { year: number; month: number };
export type UploadValidationResult = {
    /** Schema-valid source rows carrying their 1-based array index. */
    validRows: ParsedUploadRow[];
    /** Structural-invalid source rows, in source order. */
    invalidRows: ResponseOutletUploadInvalidDTO[];
    /** Unique periods detected from every valid calendar date, independent of other fields. */
    periods: UploadPeriod[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const sanitizedCode = (value: unknown, max: number): string | undefined => {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed.slice(0, max);
};

const buildInvalidRow = (
    rowNumber: number,
    candidate: unknown,
    reasons: string[],
): ResponseOutletUploadInvalidDTO => {
    if (!isRecord(candidate)) {
        return { row_number: rowNumber, reasons: ["Baris harus berupa object"] };
    }
    const uniqueReasons = [...new Set(reasons)];
    return {
        row_number: rowNumber,
        ...(sanitizedCode(candidate.outlet_code, 50) !== undefined && { outlet_code: sanitizedCode(candidate.outlet_code, 50) }),
        ...(sanitizedCode(candidate.product_code, 100) !== undefined && { product_code: sanitizedCode(candidate.product_code, 100) }),
        ...(typeof candidate.date === "string" && { date: candidate.date.slice(0, 10) }),
        reasons: uniqueReasons.length > 0 ? uniqueReasons : ["Baris tidak valid"],
    };
};

/**
 * Pure structural validation. Detects the period from each row's `date` field
 * alone (so a row with a valid date but an invalid quantity still pins the
 * month), then validates the full row. No database access here.
 */
export const validateUploadRows = (rawRows: unknown[]): UploadValidationResult => {
    const validRows: ParsedUploadRow[] = [];
    const invalidRows: ResponseOutletUploadInvalidDTO[] = [];
    const periodKeys = new Set<string>();

    rawRows.forEach((candidate, index) => {
        const rowNumber = index + 1;
        const dateCandidate = isRecord(candidate) ? candidate.date : undefined;
        const parsedDate = OutletUploadRowSchema.shape.date.safeParse(dateCandidate);
        if (parsedDate.success) periodKeys.add(parsedDate.data.slice(0, 7));

        const parsedRow = OutletUploadRowSchema.safeParse(candidate);
        if (parsedRow.success) {
            validRows.push({ row_number: rowNumber, row: parsedRow.data });
            return;
        }
        invalidRows.push(buildInvalidRow(rowNumber, candidate, parsedRow.error.issues.map((issue) => issue.message)));
    });

    const periods = [...periodKeys].map((key) => {
        const parts = key.split("-").map(Number);
        return { year: parts[0]!, month: parts[1]! };
    });

    return { validRows, invalidRows, periods };
};

/** One file pins one month; zero or multiple valid periods reject the whole upload. */
export const resolveUploadPeriod = (periods: UploadPeriod[]): UploadPeriod => {
    if (periods.length === 0) throw new BadRequestError("File tidak memuat tanggal valid", "NO_VALID_PERIOD");
    if (periods.length > 1) throw new BadRequestError("File memuat lebih dari satu periode", "MIXED_PERIOD");
    return periods[0]!;
};

/** Merge duplicate outlet × product × date rows by summing quantity (legacy behavior). */
export const mergeUploadRows = (rows: OutletUploadRowDTO[]): OutletUploadRowDTO[] => {
    const merged = new Map<string, OutletUploadRowDTO>();
    for (const row of rows) {
        const key = JSON.stringify([row.outlet_code, row.product_code, row.date]);
        const existing = merged.get(key);
        const quantity = (existing?.quantity ?? 0) + row.quantity;
        if (!Number.isFinite(quantity)) throw new BadRequestError("Total quantity tidak valid", "INVALID_QUANTITY_TOTAL");
        merged.set(key, { ...row, quantity });
    }
    return [...merged.values()].sort((a, b) =>
        a.outlet_code.localeCompare(b.outlet_code) ||
        a.product_code.localeCompare(b.product_code) ||
        a.date.localeCompare(b.date));
};

/** Compact deterministic bytes written to the active file. */
export const serializeUploadRows = (rows: OutletUploadRowDTO[]): string => JSON.stringify(rows);

export const hashUploadOutput = (serialized: string): string =>
    createHash("sha256").update(serialized).digest("hex");
