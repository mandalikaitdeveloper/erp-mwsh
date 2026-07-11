import { parse } from "csv-parse/sync";

export function ParseCSV(buffer: Buffer): string[][] {
    return parse(buffer, {
        skip_empty_lines: true,
        trim: true,
        bom: true,
    }) as string[][];
}
