import { parse } from "csv-parse/sync";
import { z } from "zod";
import { PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS } from "@erp/shared/production/recipe/import/import.schema";
import { BadRequestError, PayloadTooLargeError } from "../../../../../lib/errors.js";

// Limits of the recipe CSV (api.md → CSV and import format, BR16, S06).
export const PRODUCTION_RECIPE_IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const PRODUCTION_RECIPE_IMPORT_MAX_ROWS = 50_000;
// The multipart body holds the file and a small overhead (S06, api.md).
export const PRODUCTION_RECIPE_IMPORT_MAX_BODY_BYTES = 11 * 1024 * 1024;

export type ParsedProductionRecipeCsvRow = {
    row_number: number;
    values: Record<string, string>;
};

export type ParsedProductionRecipeCsv = {
    headers: string[];
    rows: ParsedProductionRecipeCsvRow[];
};

/** Parses the file and checks the headers (BR21). Cells are kept as text; the rows are checked later. */
export const parseProductionRecipeCsv = (buffer: Buffer): ParsedProductionRecipeCsv => {
    if (buffer.byteLength > PRODUCTION_RECIPE_IMPORT_MAX_BYTES) {
        throw new PayloadTooLargeError("Ukuran file maksimal 10 MiB");
    }

    let rawRecords: unknown;
    try {
        rawRecords = parse(buffer, { bom: true, trim: false, skip_empty_lines: true, max_record_size: 102_400 });
    } catch {
        throw new BadRequestError("Format CSV tidak valid");
    }

    let records: string[][];
    try {
        records = z.array(z.array(z.string())).parse(rawRecords);
    } catch {
        throw new BadRequestError("Format CSV tidak valid");
    }
    const headers = records[0];
    if (!headers || headers.length === 0) throw new BadRequestError("File kosong atau hanya berisi header");
    if (new Set(headers).size !== headers.length) throw new BadRequestError("Header CSV duplikat");
    for (const header of PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS) {
        if (!headers.includes(header)) throw new BadRequestError(`Header wajib '${header}' tidak ditemukan`);
    }

    const rows = records.slice(1).flatMap((record, index) =>
        record.some((cell) => cell.trim().length > 0)
            ? [{ row_number: index + 2, values: Object.fromEntries(headers.map((header, column) => [header, record[column] ?? ""])) }]
            : [],
    );
    if (rows.length > PRODUCTION_RECIPE_IMPORT_MAX_ROWS) {
        throw new PayloadTooLargeError(`File melebihi batas maksimum ${PRODUCTION_RECIPE_IMPORT_MAX_ROWS} baris`);
    }
    if (rows.length === 0) throw new BadRequestError("File kosong atau hanya berisi header");

    return { headers, rows };
};
