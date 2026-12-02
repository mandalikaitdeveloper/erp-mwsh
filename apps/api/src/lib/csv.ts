import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";

const MAX_CSV_RECORD_BYTES = 100 * 1024;
const DEFAULT_CSV_DELIMITER = ",";

export type ParseCsvOptions = {
    /** One character that splits the cells. The default is a comma. */
    delimiter?: string;
    /**
     * The most records the parse may return, header included. Blank lines are not records. The parser stops at the
     * record above the cap and throws `CsvRecordLimitError`, so it never builds the rest of the file (S22).
     * Without this option the parse has no record cap.
     */
    maxRecords?: number;
};

/** The file holds more records than `maxRecords`. */
export class CsvRecordLimitError extends Error {
    constructor(readonly maxRecords: number) {
        super(`CSV has more than ${maxRecords} records`);
        this.name = "CsvRecordLimitError";
    }
}

function csvEncoding(buffer: Buffer): "utf16le" | "utf8" {
    return buffer[0] === 0xff && buffer[1] === 0xfe ? "utf16le" : "utf8";
}

export function ParseCSV(
    buffer: Buffer,
    onRecord?: (cells: string[], sourceRow: number) => void,
    options: ParseCsvOptions = {},
): string[][] {
    let nextSourceRow = 1;
    let previousOffset = 0;
    let previousEmptyLines = 0;
    const encoding = csvEncoding(buffer);
    const { maxRecords } = options;
    const rows: string[][] = parse(buffer, {
        delimiter: options.delimiter ?? DEFAULT_CSV_DELIMITER,
        // `to` stops the parser after that many records: one record above the cap is enough to know the file is too long.
        ...(maxRecords === undefined ? {} : { to: maxRecords + 1 }),
        skip_empty_lines: true,
        trim: true,
        bom: true,
        max_record_size: MAX_CSV_RECORD_BYTES,
        on_record: (cells: string[], info) => {
            if (!onRecord) return cells;
            const sourceRow = nextSourceRow + info.empty_lines - previousEmptyLines;
            // Parser line counters double-count quoted CRLF; use physical breaks in the detected encoding.
            const source = buffer.subarray(previousOffset, info.bytes).toString(encoding);
            nextSourceRow += source.match(/\r\n|\r|\n/g)?.length ?? 0;
            previousOffset = info.bytes;
            previousEmptyLines = info.empty_lines;
            onRecord(cells, sourceRow);
            return cells;
        },
    });
    if (maxRecords !== undefined && rows.length > maxRecords) throw new CsvRecordLimitError(maxRecords);
    return rows;
}

/**
 * Read the delimiter of a CSV file from its header line.
 *
 * The header is the first line that is not blank. The function strips the BOM, reads UTF-16 LE
 * with a BOM, and ignores delimiters inside double quotes. It returns the delimiter when exactly
 * one of the `allowed` single characters appears in the header, and null for none or for a mix.
 */
export function DetectCsvDelimiter(buffer: Buffer, allowed: readonly string[]): string | null {
    const text = buffer.toString(csvEncoding(buffer)).replace(/^﻿/, "");
    const found = new Set<string>();
    let inQuotes = false;
    let headerHasContent = false;

    for (const char of text) {
        if (char === '"') {
            inQuotes = !inQuotes;
            headerHasContent = true;
        } else if (!inQuotes && (char === "\n" || char === "\r")) {
            if (headerHasContent) break;
            found.clear();
        } else {
            if (!inQuotes && allowed.includes(char)) found.add(char);
            if (inQuotes || char.trim() !== "") headerHasContent = true;
        }
    }

    return found.size === 1 ? [...found][0]! : null;
}

/**
 * Write an ExcelJS worksheet as CSV into a Buffer.
 *
 * ExcelJS's type declaration returns a broader stream type, but runtime
 * value is a Buffer — the cast is centralized here so consumer code in
 * src/modules/ never needs `as unknown as`.
 */
export async function workbookToCsvBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
    return workbook.csv.writeBuffer() as unknown as Promise<Buffer>;
}
