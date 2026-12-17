import { DATA_GROUPS, type DataGroup, type DataRow } from "./export-data.js";
import type { GateExport } from "./index.js";

/**
 * Compare step of the release gate (BR20, flow.md §4). It joins side A to side B per SKU for each data group and per
 * SKU and month for each result kind, and reports each difference as a GAP. It reads two JSON exports and writes
 * nothing. The intended differences are applied later (`intended.ts`).
 */
export const RESULT_KINDS = ["fg_forecast", "bom_need", "rm_recommendation"] as const;
export type ResultKind = (typeof RESULT_KINDS)[number];
export type GapGroup = DataGroup | ResultKind;
export type GapKind = "changed" | "missing_in_a" | "missing_in_b";

export type Gap = {
    group: GapGroup;
    sku: string;
    /** `YYYY-MM`, or null when the row has no month. */
    period: string | null;
    /** The other key columns of the row, such as `location_id=gfg-bdg, condition=GOOD`. Empty when the SKU is the key. */
    key: string;
    /** The differing field, or `(row)` when a whole row exists on one side only. */
    field: string;
    kind: GapKind;
    a: string | null;
    b: string | null;
};

/** The screens show results with two decimals; both sides round to them before they compare (flow.md §4). */
export const RESULT_DECIMALS = 2;

/** Key columns per data group. The columns `sku`, `year`, and `month` become the SKU and the period of a GAP. */
const DATA_KEYS: Record<DataGroup, readonly string[]> = {
    master: ["sku"],
    stock: ["sku", "location_id", "condition"],
    issuance: ["sku", "channel", "year", "month"],
    recipe_lines: ["sku", "component_sku"],
    suppliers: ["sku", "supplier_code"],
    open_po_lines: ["sku", "po_number"],
    work_orders: ["sku", "year", "month", "source"],
};

type Cell = string | null;
type Record_ = { group: GapGroup; sku: string; period: string | null; key: string; values: Record<string, Cell> };

const NUMERIC = /^-?\d+(\.\d+)?$/;

/** Exact text of a number: trailing zeros of the fraction drop, so `12.50` and `12.5` are equal. */
function normalizeNumericText(text: string): string {
    if (!text.includes(".")) return text;
    const trimmed = text.replace(/0+$/, "").replace(/\.$/, "");
    return trimmed === "-0" || trimmed === "" ? "0" : trimmed;
}

export function normalizeValue(value: string | number | boolean | null | undefined): Cell {
    if (value === null || value === undefined) return null;
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return normalizeNumericText(Number(value.toFixed(RESULT_DECIMALS)).toFixed(RESULT_DECIMALS));
    return NUMERIC.test(value) ? normalizeNumericText(value) : value;
}

const periodOf = (year: unknown, month: unknown): string | null =>
    year === undefined || year === null || month === undefined || month === null ? null : `${year}-${String(month).padStart(2, "0")}`;

function dataRecords(group: DataGroup, rows: readonly DataRow[], rename: (sku: string) => string): Record_[] {
    const keyColumns = DATA_KEYS[group];
    return rows.map((row) => {
        const mapped: DataRow = { ...row };
        if (typeof mapped.sku === "string") mapped.sku = rename(mapped.sku);
        if (typeof mapped.component_sku === "string") mapped.component_sku = rename(mapped.component_sku);
        const values: Record<string, Cell> = {};
        for (const [column, value] of Object.entries(mapped)) {
            if (!keyColumns.includes(column)) values[column] = normalizeValue(value);
        }
        const key = keyColumns.filter((column) => column !== "sku" && column !== "year" && column !== "month").map((column) => `${column}=${mapped[column]}`).join(", ");
        return { group, sku: String(mapped.sku), period: periodOf(mapped.year, mapped.month), key, values };
    });
}

function resultRecords(results: GateExport["results"], rename: (sku: string) => string): Record_[] {
    const records: Record_[] = [];
    for (const row of results.fg) {
        for (const entry of row.monthly) {
            records.push({
                group: "fg_forecast", sku: rename(row.sku), period: periodOf(entry.year, entry.month), key: "",
                values: { base_forecast: normalizeValue(entry.base_forecast), gross_forecast: normalizeValue(entry.gross_forecast), final_forecast: normalizeValue(entry.final_forecast) },
            });
        }
    }
    for (const row of results.rm) {
        const sku = rename(row.sku);
        records.push({ group: "bom_need", sku, period: null, key: "total", values: { total_need: normalizeValue(row.total_need) } });
        for (const entry of row.monthly) {
            records.push({ group: "bom_need", sku, period: periodOf(entry.year, entry.month), key: "", values: { effective_need: normalizeValue(entry.effective_need) } });
        }
        records.push({ group: "rm_recommendation", sku, period: null, key: "", values: { recommendation_quantity: normalizeValue(row.recommendation_quantity) } });
    }
    return records;
}

const summary = (record: Record_): string => Object.entries(record.values).map(([field, value]) => `${field}=${value ?? ""}`).join("; ");
const slot = (record: Record_): string => JSON.stringify([record.group, record.sku, record.period, record.key]);
const byValues = (left: Record_, right: Record_): number => {
    const a = JSON.stringify(left.values);
    const b = JSON.stringify(right.values);
    return a < b ? -1 : a > b ? 1 : 0;
};

export type CompareOptions = {
    /** Side A SKU → side B SKU, from the SKU rows of the mapping file (ID5). */
    skuMap?: ReadonlyMap<string, string>;
};

function groupBySlot(records: Record_[]): Map<string, Record_[]> {
    const map = new Map<string, Record_[]>();
    for (const record of records) {
        const bucket = map.get(slot(record));
        if (bucket) bucket.push(record);
        else map.set(slot(record), [record]);
    }
    for (const bucket of map.values()) bucket.sort(byValues);
    return map;
}

const gapOrder = (gap: Gap): string => JSON.stringify([RESULT_KINDS_AND_DATA.indexOf(gap.group), gap.sku, gap.period ?? "", gap.key, gap.field, gap.kind]);
const RESULT_KINDS_AND_DATA: readonly GapGroup[] = [...DATA_GROUPS, ...RESULT_KINDS];

/**
 * Compares side A and side B and returns every difference as a GAP. A row is the pair of one slot (group, SKU, month,
 * other key columns); two rows in one slot pair by sorted value. Side A SKUs pass the mapping first.
 */
export function compareExports(a: GateExport, b: GateExport, options: CompareOptions = {}): Gap[] {
    const skuMap = options.skuMap;
    const renameA = (sku: string): string => skuMap?.get(sku) ?? sku;
    const identity = (sku: string): string => sku;

    const recordsA: Record_[] = [];
    const recordsB: Record_[] = [];
    for (const group of DATA_GROUPS) {
        recordsA.push(...dataRecords(group, a.data[group], renameA));
        recordsB.push(...dataRecords(group, b.data[group], identity));
    }
    recordsA.push(...resultRecords(a.results, renameA));
    recordsB.push(...resultRecords(b.results, identity));

    const slotsA = groupBySlot(recordsA);
    const slotsB = groupBySlot(recordsB);
    const gaps: Gap[] = [];
    const base = (record: Record_): Omit<Gap, "field" | "kind" | "a" | "b"> => ({ group: record.group, sku: record.sku, period: record.period, key: record.key });

    for (const slotKey of new Set([...slotsA.keys(), ...slotsB.keys()])) {
        const rowsA = slotsA.get(slotKey) ?? [];
        const rowsB = slotsB.get(slotKey) ?? [];
        for (let index = 0; index < Math.max(rowsA.length, rowsB.length); index += 1) {
            const rowA = rowsA[index];
            const rowB = rowsB[index];
            if (rowA && !rowB) {
                gaps.push({ ...base(rowA), field: "(row)", kind: "missing_in_b", a: summary(rowA), b: null });
            } else if (rowB && !rowA) {
                gaps.push({ ...base(rowB), field: "(row)", kind: "missing_in_a", a: null, b: summary(rowB) });
            } else if (rowA && rowB) {
                for (const field of new Set([...Object.keys(rowA.values), ...Object.keys(rowB.values)])) {
                    const valueA = rowA.values[field] ?? null;
                    const valueB = rowB.values[field] ?? null;
                    if (valueA !== valueB) gaps.push({ ...base(rowA), field, kind: "changed", a: valueA, b: valueB });
                }
            }
        }
    }
    return gaps.sort((left, right) => {
        const x = gapOrder(left);
        const y = gapOrder(right);
        return x < y ? -1 : x > y ? 1 : 0;
    });
}
