import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";

const MAX_CSV_RECORD_BYTES = 100 * 1024;

export function ParseCSV(buffer: Buffer): string[][] {
    return parse(buffer, {
        skip_empty_lines: true,
        trim: true,
        bom: true,
        max_record_size: MAX_CSV_RECORD_BYTES,
    }) as string[][];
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
