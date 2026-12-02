import { CsvError, parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { BadRequestError } from "./errors.js";

const MAX_CSV_RECORD_BYTES = 100 * 1024;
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
 * Track the physical source line of each record that csv-parse emits for `utf8`.
 * Call the returned function once per record, in order, with the parser `info`.
 * It returns the 1-based line where the record starts. The parser line counters double-count
 * quoted CRLF, so the line breaks are counted in the consumed UTF-8 slice instead.
 */
export function TrackCsvSourceRows(utf8: Buffer): (info: { bytes: number; empty_lines: number }) => number {
    let nextSourceRow = 1;
    let previousOffset = 0;
    let previousEmptyLines = 0;
    return (info) => {
        const sourceRow = nextSourceRow + info.empty_lines - previousEmptyLines;
        const source = utf8.subarray(previousOffset, info.bytes).toString("utf8");
        nextSourceRow += source.match(/\r\n|\r|\n/g)?.length ?? 0;
        previousOffset = info.bytes;
        previousEmptyLines = info.empty_lines;
        return sourceRow;
    };
}

export function ParseCSV(buffer: Buffer, onRecord?: (cells: string[], sourceRow: number) => void): string[][] {
    const text = DecodeCsv(buffer);
    const utf8 = Buffer.from(text, "utf8");
    const sourceRowOf = TrackCsvSourceRows(utf8);
    try {
        return parse(utf8, {
            delimiter: DetectCsvDelimiter(text),
            skip_empty_lines: true,
            trim: true,
            max_record_size: MAX_CSV_RECORD_BYTES,
            on_record: (cells: string[], info) => {
                if (!onRecord) return cells;
                onRecord(cells, sourceRowOf(info));
                return cells;
            },
        });
    } catch (error) {
        if (error instanceof CsvError) throw new BadRequestError("Format CSV tidak valid", "INVALID_CSV_FORMAT");
        throw error;
    }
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
