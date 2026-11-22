import { FGStockNonnegativeQuantitySchema, RMStockNonnegativeQuantitySchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { ParseCSV } from "../../../../../lib/csv.js";
import { ValidationError } from "../../../../../lib/errors.js";

// Count CSV of a stock opname (api.md → Count CSV): the template and the upload parser.

export const COUNT_CSV_HEADERS = ["code", "name", "entity_type", "counted_qty"] as const;
export const COUNT_CSV_MAX_BYTES = 1024 * 1024;
export const COUNT_CSV_MAX_LINES = 2000;
const BOM = String.fromCharCode(0xfeff);

// A text cell that starts with a formula prefix gets a leading apostrophe so a spreadsheet does not run it (S18).
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const csvCell = (value: string): string => {
    const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// The parser strips one apostrophe that the template put before a formula prefix.
const stripFormulaEscape = (value: string): string => (/^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value);

export type CountTemplateRow = { code: string; name: string; entity_type: "FG" | "RM" };

export function buildCountTemplate(rows: CountTemplateRow[]): Buffer {
    const lines = [
        COUNT_CSV_HEADERS.join(","),
        ...rows.map((row) => [csvCell(row.code), csvCell(row.name), row.entity_type, ""].join(",")),
    ];
    return Buffer.from(`${BOM}${lines.join("\r\n")}\r\n`, "utf8");
}

export type ParsedCountRow = { line: number; code: string; entity_type: string; counted_qty: string };

const badFile = (message: string) => new ValidationError(message, [{ path: ["file"], message }]);

/** Parses the file in memory. Header mismatch, an empty file, or more than 2,000 lines refuse the whole file with 422. */
export function parseCountCsv(buffer: Buffer): ParsedCountRow[] {
    const lines: Array<{ cells: string[]; line: number }> = [];
    try {
        ParseCSV(buffer, (cells, sourceRow) => { lines.push({ cells, line: sourceRow }); });
    } catch {
        throw badFile("File CSV tidak dapat dibaca");
    }
    const [header, ...rows] = lines;
    if (!header) throw badFile("File CSV kosong");
    const names = header.cells.map((cell) => cell.replace(BOM, "").trim().toLowerCase());
    if (names.length !== COUNT_CSV_HEADERS.length || COUNT_CSV_HEADERS.some((expected, index) => names[index] !== expected)) {
        throw badFile(`Header harus ${COUNT_CSV_HEADERS.join(", ")}`);
    }
    if (rows.length > COUNT_CSV_MAX_LINES) throw badFile(`Maksimal ${COUNT_CSV_MAX_LINES} baris`);
    return rows.map(({ cells, line }) => ({
        line,
        code: stripFormulaEscape((cells[0] ?? "").trim()),
        entity_type: (cells[2] ?? "").trim().toUpperCase(),
        counted_qty: (cells[3] ?? "").trim(),
    }));
}

/** Validates one counted cell by its entity type (BR12). Returns the number or the reason it is refused. */
export function parseCountedQty(entityType: "FG" | "RM", cell: string): { qty: number } | { reason: string } {
    if (!/^\d+(\.\d+)?$/.test(cell)) return { reason: "Jumlah hitung harus angka 0 atau lebih" };
    const parsed = (entityType === "FG" ? FGStockNonnegativeQuantitySchema : RMStockNonnegativeQuantitySchema).safeParse(Number(cell));
    return parsed.success ? { qty: parsed.data } : { reason: parsed.error.issues[0]?.message ?? "Jumlah hitung tidak valid" };
}
