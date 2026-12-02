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

const UTF16LE_BOM = [0xff, 0xfe];
const UTF8_BOM = [0xef, 0xbb, 0xbf];

export type CsvDelimiter = "," | ";";

function startsWithBytes(buffer: Buffer, bytes: number[]): boolean {
    return bytes.every((byte, index) => buffer[index] === byte);
}

/** Decode an uploaded CSV to UTF-8 text without BOM: UTF-16LE, UTF-8, or Windows-1252 (ADR 0024 §1). */
export function DecodeCsv(buffer: Buffer): string {
    if (startsWithBytes(buffer, UTF16LE_BOM)) {
        return new TextDecoder("utf-16le").decode(buffer.subarray(UTF16LE_BOM.length));
    }
    const body = startsWithBytes(buffer, UTF8_BOM) ? buffer.subarray(UTF8_BOM.length) : buffer;
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(body);
    } catch {
        return new TextDecoder("windows-1252").decode(body);
    }
}

/**
 * Pick the separator from the header record: the first CSV record after empty lines.
 * A quote toggles the quoted state, so `""` inside quotes keeps the state unchanged.
 * `;` wins only when it occurs more often than `,` (ADR 0024 §2).
 */
export function DetectCsvDelimiter(text: string): CsvDelimiter {
    let index = 0;
    while (index < text.length && " \r\n".includes(text.charAt(index))) index += 1;
    let inQuotes = false;
    let commas = 0;
    let semicolons = 0;
    for (; index < text.length; index += 1) {
        const char = text.charAt(index);
        if (char === '"') inQuotes = !inQuotes;
        else if (!inQuotes && (char === "\r" || char === "\n")) break;
        else if (!inQuotes && char === ",") commas += 1;
        else if (!inQuotes && char === ";") semicolons += 1;
    }
    return semicolons > commas ? ";" : ",";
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
