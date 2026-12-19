import { parse } from "csv-parse/sync";
import { startsWithSpreadsheetFormula } from "@erp/shared/lib/spreadsheet-formula";
import { DecodeCsv, DetectCsvDelimiter, TrackCsvSourceRows } from "../../src/lib/csv.js";

const MAX_RECORD_BYTES = 100 * 1024;
/** The mapping file is read whole; a file over this size is refused before it is read (review finding 6). */
export const MAX_MAPPING_BYTES = 5 * 1024 * 1024;

/** Replaces every control character of a value that a refusal echoes, so a cell cannot drive the terminal (review finding 6). */
export function sanitizeEcho(text: string): string {
    return text.replace(/[\u0000-\u001f\u007f-\u009f]/g, "?");
}

export const MAPPING_HEADER = ["KIND", "SOURCE_TYPE", "SOURCE_CODE", "VALUE"] as const;
export const MAPPING_KINDS = ["SKU", "STATUS", "PREFERRED_SUPPLIER", "DROP_SUPPLIER", "LEAD_TIME", "PAIR", "UNIT", "OTHERS"] as const;
/** The CHECK `item_suppliers_lead_time_max_check` upper bound; the lower bound is 1 (`item_suppliers_lead_time_check`). */
const LEAD_TIME_MAX_DAYS = 36500;

/** `<supplier code>:<days>` or `<supplier code>:-` (days null). Null when the value has another shape. */
export function splitLeadTime(value: string): { supplier_code: string; days: number | null } | null {
    const at = value.lastIndexOf(":");
    if (at <= 0) return null;
    const supplier_code = value.slice(0, at).trim();
    const days = value.slice(at + 1).trim();
    if (supplier_code === "") return null;
    if (days === "-") return { supplier_code, days: null };
    if (!/^\d+$/.test(days)) return null;
    const count = Number(days);
    return count >= 1 && count <= LEAD_TIME_MAX_DAYS ? { supplier_code, days: count } : null;
}
export const MAPPING_STATUS_VALUES = ["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"] as const;

export type MappingKind = (typeof MAPPING_KINDS)[number];
export type MappingSourceType = "FG" | "RM";
/** The kinds that replace a data step of the rehearsal in the old system (Q42). `pair-overlay.ts` applies them; `resolveMapping` does not see them. */
export const OVERLAY_KINDS = ["PAIR", "UNIT", "OTHERS"] as const;
export const isOverlayKind = (kind: MappingKind): boolean => (OVERLAY_KINDS as readonly string[]).includes(kind);

export type MappingRow = {
    /** The physical line of the row in the file (the header is line 1). */
    line: number;
    kind: MappingKind;
    source_type: MappingSourceType;
    source_code: string;
    value: string;
};

export type MappingRefusal = { line: number; reason: string };
export type ParsedMappingFile = { rows: MappingRow[]; refusals: MappingRefusal[] };

const isKind = (value: string): value is MappingKind => (MAPPING_KINDS as readonly string[]).includes(value);
const isSourceType = (value: string): value is MappingSourceType => value === "FG" || value === "RM";

/**
 * Reads the mapping file of data.md §3: one CSV, UTF-8, comma or semicolon delimiter (ADR 0024 reader).
 * This step checks only the shape of each row. The meaning of a row (does it resolve a blocker) is
 * checked by `resolveMapping`. Every refusal names its line; the run stops when one exists.
 */
export function parseMappingFile(buffer: Buffer): ParsedMappingFile {
    let records: RawRecord[];
    try {
        records = readRecords(buffer);
    } catch {
        return { rows: [], refusals: [{ line: 1, reason: "Format CSV tidak valid" }] };
    }
    const header = records[0];
    const headerCells = header?.cells.map((cell) => cell.trim());
    if (!header || !headerCells || MAPPING_HEADER.some((name, index) => headerCells[index] !== name) || headerCells.length !== MAPPING_HEADER.length) {
        return { rows: [], refusals: [{ line: header?.line ?? 1, reason: `Header harus ${MAPPING_HEADER.join(",")}` }] };
    }

    const rows: MappingRow[] = [];
    const refusals: MappingRefusal[] = [];
    const seen = new Set<string>();
    for (const { cells, line } of records.slice(1)) {
        const reason = checkRow(cells);
        if (reason !== null) {
            refusals.push({ line, reason: sanitizeEcho(reason) });
            continue;
        }
        const [kind, source_type, source_code, value] = cells.map((cell) => cell.trim()) as [MappingKind, MappingSourceType, string, string];
        // DROP_SUPPLIER may repeat for one source with different suppliers; the other kinds hold one value per source.
        // LEAD_TIME repeats per supplier: the key holds the supplier part of VALUE.
        const key = kind === "DROP_SUPPLIER" ? `${kind}|${source_type}|${source_code}|${value}`
            : kind === "LEAD_TIME" ? `${kind}|${source_type}|${source_code}|${splitLeadTime(value)?.supplier_code ?? value}`
            : `${kind}|${source_type}|${source_code}`;
        if (seen.has(key)) {
            refusals.push({ line, reason: "Baris ganda untuk sumber dan jenis yang sama" });
            continue;
        }
        seen.add(key);
        rows.push({ line, kind, source_type, source_code, value });
    }
    return { rows, refusals };
}

type RawRecord = { cells: string[]; line: number };

/**
 * ADR 0024 primitives: decode (UTF-8, UTF-16LE, Windows-1252), detect `,` or `;`, track the physical line.
 * Cells stay untrimmed here, so the formula guard sees a leading tab or CR. A short or long row is not a CSV
 * error: it gets its own refusal with its line (`relax_column_count`).
 */
function readRecords(buffer: Buffer): RawRecord[] {
    const text = DecodeCsv(buffer);
    const utf8 = Buffer.from(text, "utf8");
    const lineOf = TrackCsvSourceRows(utf8);
    const records: RawRecord[] = [];
    parse(utf8, {
        delimiter: DetectCsvDelimiter(text),
        skip_empty_lines: true,
        relax_column_count: true,
        max_record_size: MAX_RECORD_BYTES,
        on_record: (cells: string[], info: { bytes: number; empty_lines: number }) => {
            records.push({ cells, line: lineOf(info) });
            return cells;
        },
    });
    return records.map(({ cells, line }) => ({ cells, line }));
}

function checkRow(rawCells: string[]): string | null {
    if (rawCells.length !== MAPPING_HEADER.length) return `Baris harus punya ${MAPPING_HEADER.length} kolom`;
    // ADR 0024 formula guard on every cell, raw and trimmed, before any other meaning is read.
    if (rawCells.some((cell) => startsWithSpreadsheetFormula(cell) || startsWithSpreadsheetFormula(cell.trim()))) {
        return "Sel diawali karakter formula (', =, +, -, @, tab, atau CR)";
    }
    const cells = rawCells.map((cell) => cell.trim());
    const [kind, sourceType, sourceCode, value] = cells as [string, string, string, string];
    if (!isKind(kind)) return `KIND tidak dikenal: ${kind}`;
    if (!isSourceType(sourceType)) return `SOURCE_TYPE harus FG atau RM: ${sourceType}`;
    if (sourceCode === "" || value === "") return "SOURCE_CODE dan VALUE wajib diisi";
    if (kind === "STATUS") {
        if (sourceType !== "FG") return "STATUS hanya berlaku untuk FG";
        if (!(MAPPING_STATUS_VALUES as readonly string[]).includes(value)) return `VALUE STATUS harus ${MAPPING_STATUS_VALUES.join(", ")}`;
    }
    if (kind === "PAIR" && sourceType !== "RM") return "PAIR hanya berlaku untuk RM";
    if (kind === "OTHERS") {
        if (sourceType !== "FG") return "OTHERS hanya berlaku untuk FG";
        if (value !== "false") return "VALUE OTHERS harus false";
    }
    if (kind === "LEAD_TIME" && splitLeadTime(value) === null) {
        return `VALUE LEAD_TIME harus <kode supplier>:<hari 1-${LEAD_TIME_MAX_DAYS}> atau <kode supplier>:-`;
    }
    return null;
}
