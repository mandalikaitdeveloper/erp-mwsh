import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";

export function ParseCSV(buffer: Buffer): string[][] {
    return parse(buffer, {
        skip_empty_lines: true,
        trim: true,
        bom: true,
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
