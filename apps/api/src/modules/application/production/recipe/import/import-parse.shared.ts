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

    // The header is record 0. The parse stops at the first data row over the cap, so a larger file is not read to its end (S06).
    // The cap counts data rows, not lines: csv-parse counts blank lines in its line limit.
    let recordIndex = 0;
    let dataRowCount = 0;
    const checkRowCap = (record: string[]): string[] => {
        const isHeader = recordIndex === 0;
        recordIndex += 1;
        if (!isHeader && record.some((cell) => cell.trim().length > 0)) {
            dataRowCount += 1;
            if (dataRowCount > PRODUCTION_RECIPE_IMPORT_MAX_ROWS) {
                throw new PayloadTooLargeError(`File melebihi batas maksimum ${PRODUCTION_RECIPE_IMPORT_MAX_ROWS} baris`);
            }
        }
        return record;
    };

    let rawRecords: unknown;
    try {
        rawRecords = parse(buffer, { bom: true, trim: false, skip_empty_lines: true, max_record_size: 102_400, on_record: checkRowCap });
    } catch (error) {
        if (error instanceof PayloadTooLargeError) throw error;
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
    if (rows.length === 0) throw new BadRequestError("File kosong atau hanya berisi header");

    return { headers, rows };
};
