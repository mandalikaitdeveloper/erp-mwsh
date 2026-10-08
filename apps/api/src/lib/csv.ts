import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";

const MAX_CSV_RECORD_BYTES = 100 * 1024;

export function ParseCSV(buffer: Buffer, onRecord?: (cells: string[], sourceRow: number) => void): string[][] {
    let nextSourceRow = 1;
    let previousOffset = 0;
    let previousEmptyLines = 0;
    const encoding = buffer[0] === 0xff && buffer[1] === 0xfe ? "utf16le" : "utf8";
    return parse(buffer, {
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
