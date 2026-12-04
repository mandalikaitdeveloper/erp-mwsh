import { csvNumberMessage, parseCsvNumber } from "@erp/shared/lib/csv-number";
import { FGStockNonnegativeQuantitySchema, RMStockNonnegativeQuantitySchema } from "@erp/shared/inventory/stock-condition/stock-condition.schema";
import { ParseCSV } from "../../../../../lib/csv.js";
import { ValidationError } from "../../../../../lib/errors.js";

// Count CSV of a stock opname (api.md → Count CSV): the template and the upload parser.

export const COUNT_CSV_HEADERS = ["sku", "counted_qty"] as const;
const COUNT_CSV_LEGACY_HEADERS = ["code", "name", "entity_type", "counted_qty"] as const;
const COUNT_CSV_LEGACY_HEADERS_WITH_ID = [...COUNT_CSV_LEGACY_HEADERS, "item_id"] as const;
export const COUNT_CSV_MAX_BYTES = 1024 * 1024;
export const COUNT_CSV_MAX_LINES = 2000;
const BOM = String.fromCharCode(0xfeff);

// A text cell that starts with a formula prefix gets a leading apostrophe so a spreadsheet does not run it (S18).
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const csvCell = (value: string): string => {
    const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

// New SKU cells escape formula prefixes and leading apostrophes; legacy cells keep their old escape rule.
const escapeSku = (value: string): string => (/^['=+\-@\t\r]/.test(value) ? `'${value}` : value);
const stripSkuEscape = (value: string): string => (/^''/.test(value) || /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value);

// Legacy cells strip one apostrophe that the old template put before a formula prefix.
const stripFormulaEscape = (value: string): string => (/^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value);

export type CountTemplateRow = { sku: string };

export function buildCountTemplate(rows: CountTemplateRow[]): Buffer {
    const lines = [
        COUNT_CSV_HEADERS.join(","),
        ...rows.map((row) => {
            return [csvCell(escapeSku(row.sku)), ""].join(",");
        }),
    ];
    return Buffer.from(`${BOM}${lines.join("\r\n")}\r\n`, "utf8");
}

export type ParsedCountRow = {
    line: number;
    format: "sku" | "legacy";
    sku: string;
    code: string;
    entity_type: string;
    counted_qty: string;
    item_id: string;
};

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
    const names = header.cells.map((cell, index) => {
        const withoutLiteralBom = index === 0 ? cell.replace(/^\u00ef\u00bb\u00bf/, "") : cell;
        return withoutLiteralBom.replace(BOM, "").trim().toLowerCase();
    });
    const isSkuFormat = names.length === COUNT_CSV_HEADERS.length
        && names.every((name, index) => name === COUNT_CSV_HEADERS[index]);
    const isLegacyFormat = names.length === COUNT_CSV_LEGACY_HEADERS.length
        && names.every((name, index) => name === COUNT_CSV_LEGACY_HEADERS[index]);
    const isLegacyFormatWithId = names.length === COUNT_CSV_LEGACY_HEADERS_WITH_ID.length
        && names.every((name, index) => name === COUNT_CSV_LEGACY_HEADERS_WITH_ID[index]);
    if (!isSkuFormat && !isLegacyFormat && !isLegacyFormatWithId) {
        throw badFile(`Header harus ${COUNT_CSV_HEADERS.join(", ")} atau format Stock Opname lama`);
    }
    if (rows.length > COUNT_CSV_MAX_LINES) throw badFile(`Maksimal ${COUNT_CSV_MAX_LINES} baris`);
    return rows.map(({ cells, line }) => {
        if (isSkuFormat) {
            const sku = stripSkuEscape((cells[0] ?? "").trim());
            return { line, format: "sku", sku, code: sku, entity_type: "", counted_qty: (cells[1] ?? "").trim(), item_id: "" };
        }
        const code = stripFormulaEscape((cells[0] ?? "").trim());
        return {
            line,
            format: "legacy",
            sku: code,
            code,
            entity_type: (cells[2] ?? "").trim().toUpperCase(),
            counted_qty: (cells[3] ?? "").trim(),
            item_id: stripFormulaEscape((cells[4] ?? "").trim()),
        };
    });
}

/** An ITEM opname takes the SKU header only: the old code, name, entity_type header has no meaning there (BR62). */
export function parseItemCountCsv(buffer: Buffer): ParsedCountRow[] {
    const rows = parseCountCsv(buffer);
    if (rows.some((row) => row.format !== "sku")) throw badFile(`Header harus ${COUNT_CSV_HEADERS.join(", ")}`);
    return rows;
}

/** Validates one counted cell by its entity type (BR12). Returns the number or the reason it is refused. */
export function parseCountedQty(entityType: "FG" | "RM", cell: string): { qty: number } | { reason: string } {
    const counted = parseCsvNumber(cell);
    if (!counted.ok) return { reason: csvNumberMessage(cell, counted.reason) };
    if (counted.value === undefined) return { reason: "Jumlah hitung harus angka 0 atau lebih" };
    const parsed = (entityType === "FG" ? FGStockNonnegativeQuantitySchema : RMStockNonnegativeQuantitySchema).safeParse(counted.value);
    return parsed.success ? { qty: parsed.data } : { reason: parsed.error.issues[0]?.message ?? "Jumlah hitung tidak valid" };
}
