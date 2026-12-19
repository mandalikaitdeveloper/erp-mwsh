import { KERTAS_TESTER_SKU_PREFIXES } from "@erp/shared/forecast/rm/planning-constants";
import { allocateStock } from "../../src/lib/planning/forecast.stock-allocation.utils.js";
import { normalizeValue, type Gap } from "./compare.js";
import type { DataRow } from "./export-data.js";
import type { FgResultRow, ForecastSettingsFacts, RmResultRow } from "./export-results.js";
import type { GateExport } from "./index.js";
import { renameSku, type SkuMapping } from "./mapping.js";

/**
 * Value relations of the slice rules (T8, plan note N2). Each relation names the exact link between the side A and the
 * side B value of one class of differences. A GAP leaves the report only when its values obey the relation, so a
 * different difference of the same SKU stays a GAP. The facts come from the two exports; the SKU keys are side B SKUs.
 *
 * Classes (docs/modules/item/release gap analysis, T6): X1 whole-unit floor, X3 own gross forecast of a paired FG item,
 * X2 and X4 paired RM stock in the FG item stock, X6 Kertas Tester member recommendation, Y3 Kertas Absorb need of 0.
 * X5 and Y2 are fixed in code (T8b, T8c) and need no relation. Q32: a KT anchor member in RM Issuance mode has need 0 (own issuance 0).
 * T8g: Z1 (Q30) the KT recipe line of an anchor member, and the Kertas Absorb need and recommendation derived from the member stock (X2, X6).
 */
export const RELATIONS = [
    "whole_unit_floor", "own_gross_paired_fg", "allocation_with_paired_stock", "follows_paired_allocation", "anchor_member_recommendation", "need_from_issuance",
    "anchor_member_own_issuance", "anchor_member_line_unit", "anchor_need_from_member_stock", "anchor_recommendation_from_member_stock",
    // T24 (plan S12c-2 N14): P, R, S, and ID3 of the production clones.
    "flagged_item_component", "paired_own_stock_recommendation", "own_issuance_safety", "category_case_merge",
    // T29 (plan S12c-2 N15): C of the production clones, the carried balance in RM planning.
    "carried_stock_recommendation",
] as const;
export type Relation = (typeof RELATIONS)[number];

/** A result value has two decimals: the allocation relations accept a difference below one hundredth plus float noise. */
const TOLERANCE = 0.011;

/** T24: `base` and the M1 read inputs (`model`, `actionable`, `ratio`, `addRatio`) are absent in an export made before T24. */
type FgMonthFacts = {
    gross: number | null; final: number | null; base?: number | null;
    model?: string | null; actionable?: boolean | null; ratio?: number | null; addRatio?: number | null;
};
type FgFacts = ReadonlyMap<string, FgMonthFacts>;
/** `horizon`: the months that the total sums (`total_need_horizon_effective`); absent in an old export, then the total sums every month of the row. */
type RmFacts = { months: number; firstPeriod?: string; inQc?: number; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
/** A member of an anchor group by its side B SKU (T8g): its anchor SKU, its pieces per sheet, and the KG per sheet of the group. */
type AnchorFact = { anchor: string; yield: number; kg: number };
/** BR8: the member stock and open PO cover the months before this horizon first, then the member safety, then the later months (A; the group horizon of the dev clones). */
const MEMBER_COVER_HORIZON = 3;
type RecipeLine = { fg: string; quantity: number; useSize: boolean };

export type RelationFacts = {
    pairedFg: ReadonlySet<string>;
    /** FG Forecast per SKU and period, FG rows and Others rows, side A and side B. */
    fgA: ReadonlyMap<string, FgFacts>;
    fgB: ReadonlyMap<string, FgFacts>;
    /** Side A GOOD stock per FG SKU, paired RM rows included (data.md §1, §2). */
    stockA: ReadonlyMap<string, number>;
    /** Side A recipe lines of live ACTIVE or FAVOURITE FGs, per component SKU, self lines left out. */
    linesA: ReadonlyMap<string, readonly RecipeLine[]>;
    rmA: ReadonlyMap<string, RmFacts>;
    rmB: ReadonlyMap<string, RmFacts>;
    /** Side B recipe lines per component SKU: recipe item SKU and quantity. */
    linesB: ReadonlyMap<string, readonly { recipe: string; quantity: number; useSize: boolean }[]>;
    /** FG size per FG SKU from the exported master of each side (null when the row has none). A `use_size_calc` line multiplies by it. */
    sizeA: ReadonlyMap<string, number | null>;
    sizeB: ReadonlyMap<string, number | null>;
    /** Side B issuance per SKU and period (all channels). */
    issuanceB: ReadonlyMap<string, ReadonlyMap<string, number>>;
    /** Side A anchor group members per member SKU (T8g). Empty for an export made before T8g. */
    anchorMembers: ReadonlyMap<string, AnchorFact>;
    /**
     * SKUs with an open PO line (side A). The outstanding quantity is not in the export (it comes from the purchase coverage and the receipts), so a
     * member with an open PO has no exact cover, and the KA relations refuse it.
     */
    openPoSkus: ReadonlySet<string>;
    /**
     * T8h: the outstanding open PO per member SKU on each side (the export field `open_po_outstanding`). Absent for an export made before T8h; then a
     * member with an open PO line has no exact cover and the KA relations refuse it.
     */
    openPoA?: ReadonlyMap<string, number>;
    openPoB?: ReadonlyMap<string, number>;
    /** S12c-2 CODE review F1: side A GOOD carried stock of keys with no cutover-month row, per SKU. Absent for an export made before it; rule C then refuses. */
    carriedOnlyA?: ReadonlyMap<string, number>;
    /** T24: side B GOOD stock per item SKU (every exported location: the live item stock of the BOM and the RM planning). */
    stockB: ReadonlyMap<string, number>;
    /** T24: side A FG SKUs with `count_fg_stock_in_rm_planning` on (ID1); rule R leaves them to ID1. */
    countFgStock: ReadonlySet<string>;
    /** T24: side A FG status and the Others flag of each side, per SKU. */
    statusA: ReadonlyMap<string, string>;
    othersA: ReadonlyMap<string, boolean>;
    othersB: ReadonlyMap<string, boolean>;
    /** T24: the forecast settings of each build after its runs. Absent in an export made before T24: the M1 read and rule S then refuse. */
    settingsA?: ForecastSettingsFacts;
    settingsB?: ForecastSettingsFacts;
};

const periodOf = (year: number, month: number): string => `${year}-${String(month).padStart(2, "0")}`;

function fgFacts(rows: readonly FgResultRow[], rename: (sku: string) => string): Map<string, FgFacts> {
    return new Map(rows.map((row) => [rename(row.sku), new Map(row.monthly.map((entry) => [periodOf(entry.year, entry.month), {
        gross: entry.gross_forecast, final: entry.final_forecast, base: entry.base_forecast,
        ...(entry.model_used !== undefined ? { model: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { addRatio: entry.add_ss_ratio } : {}),
    }]))]));
}

function rmFacts(rows: readonly RmResultRow[], rename: (row: RmResultRow) => string): Map<string, RmFacts> {
    return new Map(rows.map((row) => [rename(row), {
        months: row.monthly.length,
        ...(row.monthly[0] !== undefined ? { firstPeriod: periodOf(row.monthly[0].year, row.monthly[0].month) } : {}),
        total: row.total_need,
        ...(row.safety_stock !== undefined ? { safety: row.safety_stock } : {}),
        ...(row.stock !== undefined ? { stock: row.stock } : {}),
        ...(row.anchor_stock !== undefined ? { anchorStock: row.anchor_stock } : {}),
        ...(row.total_horizon !== undefined ? { horizon: row.total_horizon } : {}),
        ...(row.in_qc !== undefined ? { inQc: row.in_qc } : {}),
        ...(row.anchor_base !== undefined ? { base: row.anchor_base } : {}),
        ...(row.anchor_yield !== undefined ? { yield: row.anchor_yield } : {}),
    }]));
}

const text = (row: DataRow, key: string): string => String(row[key] ?? "");
function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
}

/** Facts of the value relations. `pairedFgSkus` holds side B SKUs (the mapping is applied). */
export function buildRelationFacts(a: GateExport, b: GateExport, skuMapping: SkuMapping, pairedFgSkus: ReadonlySet<string>): RelationFacts {
    const renameFg = (sku: string): string => renameSku(skuMapping, sku, "FG", null);
    const renameRow = (row: DataRow, sku = "sku", type = "src_type", id = "src_id"): string => renameSku(skuMapping, text(row, sku), row[type], row[id]);

    const activeFg = new Set<string>();
    for (const row of a.data.master) {
        if (row.type === "FG" && row.deleted !== true && (row.status === "ACTIVE" || row.status === "FAVOURITE")) activeFg.add(renameRow(row));
    }
    const stockA = new Map<string, number>();
    for (const row of a.data.stock) {
        if (row.condition === "GOOD") stockA.set(renameRow(row), (stockA.get(renameRow(row)) ?? 0) + Number(row.qty));
    }
    const linesA = new Map<string, RecipeLine[]>();
    for (const row of a.data.recipe_lines) {
        const fg = renameRow(row);
        const component = renameRow(row, "component_sku", "component_src_type", "component_src_id");
        if (fg === component || !activeFg.has(fg)) continue;
        pushTo(linesA, component, { fg, quantity: Number(row.quantity), useSize: row.use_size_calc === true });
    }
    const linesB = new Map<string, { recipe: string; quantity: number; useSize: boolean }[]>();
    // The API applies the line unit ratio to the item unit (lineRatio, itemBomProduct); a line with no listed ratio has ratio 1 (d1-F2).
    // One recipe and component pair can hold several lines with different units, so the ratio is matched by the recipe line id.
    const ratioB = new Map((b.recipe_line_ratios ?? []).map((row) => [row.line_id, Number(row.n) / Number(row.d)]));
    for (const row of b.data.recipe_lines) {
        const recipe = text(row, "sku");
        const component = text(row, "component_sku");
        pushTo(linesB, component, { recipe, quantity: Number(row.quantity) * (ratioB.get(text(row, "line_id")) ?? 1), useSize: row.use_size_calc === true });
    }
    const sizes = (rows: readonly DataRow[], rename: (row: DataRow) => string): Map<string, number | null> =>
        new Map(rows.filter((row) => row.type === "FG").map((row) => [rename(row), row.size === null || row.size === undefined ? null : Number(row.size)]));
    const sizeA = sizes(a.data.master, (row) => renameRow(row));
    const sizeB = sizes(b.data.master, (row) => text(row, "sku"));
    const issuanceB = new Map<string, Map<string, number>>();
    for (const row of b.data.issuance) {
        const months = issuanceB.get(text(row, "sku")) ?? new Map<string, number>();
        const period = periodOf(Number(row.year), Number(row.month));
        months.set(period, (months.get(period) ?? 0) + Number(row.qty));
        issuanceB.set(text(row, "sku"), months);
    }
    const anchorMembers = new Map<string, AnchorFact>();
    for (const member of a.anchor_members ?? []) {
        const memberYield = Number(member.yield);
        const kg = Number(member.kg_per_sheet);
        if (memberYield > 0 && kg > 0) anchorMembers.set(renameFg(member.sku), { anchor: renameSku(skuMapping, member.anchor_sku, "RM", member.anchor_src_id ?? null), yield: memberYield, kg });
    }
    const openPoSkus = new Set(a.data.open_po_lines.map((row) => renameRow(row)));
    const stockB = new Map<string, number>();
    for (const row of b.data.stock) {
        if (row.condition === "GOOD") stockB.set(text(row, "sku"), (stockB.get(text(row, "sku")) ?? 0) + Number(row.qty));
    }
    const statusA = new Map<string, string>();
    const othersA = new Map<string, boolean>();
    for (const row of a.data.master) {
        if (row.type !== "FG") continue;
        statusA.set(renameRow(row), text(row, "status"));
        othersA.set(renameRow(row), row.is_others === true);
    }
    const othersB = new Map(b.data.master.map((row) => [text(row, "sku"), row.is_others === true]));
    // Side A names an RM with no FG by its RM id (the mapping key, as the result rows do); a row without a source type (an older export) is a paired FG.
    const outstanding = (rows: GateExport["open_po_outstanding"], rename: (row: { sku: string; src_type?: "FG" | "RM"; src_id?: string | null }) => string): Map<string, number> | undefined =>
        rows === undefined ? undefined : new Map(rows.map((row) => [rename(row), Number(row.quantity)]));
    const carriedOnlyA = a.carried_only_stock === undefined ? undefined : new Map<string, number>();
    for (const row of a.carried_only_stock ?? []) {
        const sku = row.src_type === "RM" ? renameSku(skuMapping, row.sku, "RM", row.src_id) : renameFg(row.sku);
        carriedOnlyA!.set(sku, (carriedOnlyA!.get(sku) ?? 0) + Number(row.qty));
    }
    return {
        ...(carriedOnlyA ? { carriedOnlyA } : {}),
        openPoA: outstanding(a.open_po_outstanding, (row) => (row.src_type === "RM" ? renameSku(skuMapping, row.sku, "RM", row.src_id ?? null) : renameFg(row.sku))),
        openPoB: outstanding(b.open_po_outstanding, (row) => row.sku),
        pairedFg: pairedFgSkus,
        fgA: fgFacts([...a.results.fg, ...(a.results.fg_others ?? [])], renameFg),
        fgB: fgFacts([...b.results.fg, ...(b.results.fg_others ?? [])], (sku) => sku),
        stockA, linesA, linesB, sizeA, sizeB, issuanceB, anchorMembers, openPoSkus,
        stockB, countFgStock: new Set((a.count_fg_stock_skus ?? []).map(renameFg)), statusA, othersA, othersB,
        ...(a.results.settings ? { settingsA: a.results.settings } : {}),
        ...(b.results.settings ? { settingsB: b.results.settings } : {}),
        rmA: rmFacts(a.results.rm, (row) => renameSku(skuMapping, row.sku, "RM", row.src_id)),
        rmB: rmFacts(b.results.rm, (row) => row.sku),
    };
}

const num = (value: string | null): number => (value === null ? Number.NaN : Number(value));
const close = (left: number, right: number): boolean => Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= TOLERANCE;
/**
 * Rules R, S, and C: the exported value equals the expected recommendation after the compare rounding, or sits on the .xx5 boundary of it (the API sums its
 * decimals in another order, so 10643.925 can round to either side: mandalika FO-FEE). A value that is 0.01 away is not on the boundary and stays a GAP.
 */
const BOUNDARY = 0.005 + 1e-9;
const matchesExpected = (value: string | null, expected: number): boolean => equals(value, expected) || (Number.isFinite(num(value)) && Math.abs(num(value) - expected) <= BOUNDARY);
/** Exact text equality after the compare step rounding, so a boundary value rounds one way only. */
const equals = (value: string | null, expected: number): boolean => value !== null && normalizeValue(expected) === value;

/** The part of a BOM need or recommendation GAP that the relations read: which field, which month. */
type Slot = { kind: "month"; period: string } | { kind: "total" } | { kind: "recommendation" };
function slotOf(gap: Gap): Slot | null {
    if (gap.kind !== "changed" || gap.a === null || gap.b === null) return null;
    if (gap.group === "bom_need" && gap.field === "effective_need" && gap.period !== null) return { kind: "month", period: gap.period };
    if (gap.group === "bom_need" && gap.field === "total_need" && gap.period === null) return { kind: "total" };
    if (gap.group === "rm_recommendation" && gap.field === "recommendation_quantity") return { kind: "recommendation" };
    return null;
}

/** The side facts that the BOM input of one FG month reads (T24). */
type BomSide = { fg: ReadonlyMap<string, FgFacts>; stock: ReadonlyMap<string, number>; others: ReadonlyMap<string, boolean>; settings?: ForecastSettingsFacts };
const sideA = (facts: RelationFacts): BomSide => ({ fg: facts.fgA, stock: facts.stockA, others: facts.othersA, ...(facts.settingsA ? { settings: facts.settingsA } : {}) });
const sideB = (facts: RelationFacts): BomSide => ({ fg: facts.fgB, stock: facts.stockB, others: facts.othersB, ...(facts.settingsB ? { settings: facts.settingsB } : {}) });

/** True when the build reads the MODEL M1 of this FG month (both builds: FG Forecast mode, a non-PERCENTAGE M1 row, an FG that is not Others). */
function readsModelM1(sku: string, period: string, months: FgFacts, side: BomSide): boolean {
    const entry = months.get(period);
    const first = months.keys().next().value;
    return side.settings?.fg_forecast_active === true && period === first && entry?.model !== undefined && entry.model !== null
        && entry.model !== "PERCENTAGE" && side.others.get(sku) !== true;
}

/**
 * The FG Forecast value that one month of an FG passes to its recipe lines (T24, X1 with the MODEL M1 read). Both builds replace the gross M1 by
 * max(0, final - base x (safety ratio + additional ratio) / 100) when `readsModelM1` holds (`recipe-bom.shared.ts` resolveModelSafety; the safety part is 0
 * for a row that is not actionable or has no safety row), then allocate against the FG stock. The exported final is after that allocation, so the
 * read is rebuilt only for an FG with no GOOD stock; else null. Every other month passes its final. Null when a value is missing.
 */
function bomInput(sku: string, period: string, side: BomSide): number | null {
    const months = side.fg.get(sku);
    const entry = months?.get(period);
    if (months === undefined || entry === undefined || entry.final === null) return null;
    if (!readsModelM1(sku, period, months, side)) return entry.final;
    if ((side.stock.get(sku) ?? 0) !== 0 || entry.actionable === undefined || entry.actionable === null) return null;
    const hasRatio = entry.ratio !== undefined && entry.ratio !== null;
    // An actionable row with a safety ratio needs its base and its additional ratio (null is 0; a missing key is an older export): else refuse.
    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null || entry.addRatio === undefined)) return null;
    const part = entry.actionable && hasRatio ? Math.max(0, entry.base! * (entry.ratio! + (entry.addRatio ?? 0)) / 100) : 0;
    return Math.max(0, entry.final - part);
}

/**
 * P (T24, rm-items ID9, BR26a): the side B months that an FG item with "Rencanakan Pembelian" passes to its components: its gross forecast allocated
 * against its GOOD stock plus its outstanding open PO, each month rounded (`recipe-bom.item.shared.ts` allocateBomForecast). Side B plans every paired
 * FG of side A this way (BR6: the script sets the flag for an FG with a paired RM). Null when the open PO export is absent or a value is missing, or
 * when the build reads a MODEL M1 (the exported final is after the stock allocation, so the read cannot be rebuilt).
 */
function flaggedNet(sku: string, facts: RelationFacts): Map<string, number> | null {
    const months = facts.fgB.get(sku);
    if (months === undefined || facts.openPoB === undefined) return null;
    const periods = [...months.keys()];
    if (readsModelM1(sku, periods[0]!, months, sideB(facts))) return null;
    const gross: number[] = [];
    for (const period of periods) {
        const value = months.get(period)!.gross;
        if (value === null) return null;
        gross.push(value);
    }
    const { final } = allocateStock(gross, (facts.stockB.get(sku) ?? 0) + (facts.openPoB.get(sku) ?? 0), []);
    return new Map(periods.map((period, index) => [period, Math.round(final[index]!)]));
}

/**
 * X1 need per month from the exported FG forecasts: side A floors each recipe line to whole units (floor(round(input A) x quantity)) and sums
 * the lines; side B keeps the decimals (round(input B) x quantity). The input is the BOM input of the month (`bomInput`: the final, or the MODEL M1 read).
 * A `use_size_calc` line multiplies by the size of its FG first (side A: before the floor, recipe-bom.utils.ts convertBomAmount; side B: exact,
 * itemBomProduct). Null when a line has no forecast, an input is null, or a size line has no size. With `netFlagged` (rule P), a side B line of a paired
 * FG takes the months of `flaggedNet` instead of its input, and its input may differ from side A.
 */
function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number, netFlagged = false): { periods: string[]; a: number[]; b: number[] } | null {
    const linesA = facts.linesA.get(sku);
    const linesB = facts.linesB.get(sku);
    if (linesA === undefined || linesA.length === 0 || linesB === undefined) return null;
    const factor = (useSize: boolean, size: number | null | undefined): number | null => {
        if (!useSize) return 1;
        return size === null || size === undefined || !Number.isFinite(size) || size <= 0 ? null : size;
    };
    // The item row holds its own month count (its horizon); the forecast of a line FG can hold more. Need and total follow the first `months` periods.
    const periods = [...(facts.fgA.get(linesA[0]!.fg)?.keys() ?? [])].slice(0, months);
    if (periods.length === 0 || periods.length !== months) return null;
    const a = periods.map(() => 0);
    const b = periods.map(() => 0);
    const atA = sideA(facts);
    const atB = sideB(facts);
    for (const line of linesA) {
        const multiplier = factor(line.useSize, facts.sizeA.get(line.fg));
        if (!facts.fgA.has(line.fg) || multiplier === null) return null;
        for (const [index, period] of periods.entries()) {
            const input = bomInput(line.fg, period, atA);
            if (input === null) return null;
            a[index]! += Math.floor(Math.round(input) * line.quantity * multiplier + 1e-9);
        }
    }
    for (const line of linesB) {
        const monthsB = facts.fgB.get(line.recipe);
        // A recipe item with no forecast on either side is not planned (a DISCONTINUE FG): side A leaves its line out (linesA), so it adds 0 here.
        if (monthsB === undefined && !facts.fgA.has(line.recipe)) continue;
        const multiplier = factor(line.useSize, facts.sizeB.get(line.recipe));
        if (monthsB === undefined || multiplier === null) return null;
        const net = netFlagged && facts.pairedFg.has(line.recipe) ? flaggedNet(line.recipe, facts) : undefined;
        if (net === null) return null;
        for (const [index, period] of periods.entries()) {
            if (net !== undefined) {
                const value = net.get(period);
                if (value === undefined) return null;
                b[index]! += value * line.quantity * multiplier;
                continue;
            }
            const input = bomInput(line.recipe, period, atB);
            const inputA = facts.fgA.has(line.recipe) ? bomInput(line.recipe, period, atA) : null;
            if (input === null || inputA === null) return null;
            // A forecast that differs between the sides is not the unflooring of the lines: the other relations (X2, X4) or a GAP own it.
            if (Math.round(inputA) !== Math.round(input)) return null;
            b[index]! += Math.round(input) * line.quantity * multiplier;
        }
    }
    return { periods, a, b };
}

/**
 * X1: both values of the GAP equal the rebuilt values (compare step rounding). Need per month and the total follow wholeUnitNeeds; the recommendation is
 * max(0, total + safety - stock - open PO) on each side from the exported fields, with the total rebuilt and equal to the exported total of the row.
 * A difference that the unflooring of the lines does not give stays a GAP, however small. With `netFlagged` it is rule P (T24).
 */
function wholeUnitRelation(gap: Gap, facts: RelationFacts, netFlagged: boolean): boolean {
    const slot = slotOf(gap);
    const rowA = facts.rmA.get(gap.sku);
    const rowB = facts.rmB.get(gap.sku);
    if (slot === null || rowA === undefined || rowB === undefined || rowA.months !== rowB.months) return false;
    const needs = wholeUnitNeeds(gap.sku, facts, rowA.months, netFlagged);
    if (needs === null) return false;
    // The total sums the first `horizon` months of the row (the item's total need horizon), never a fixed count; both sides must hold the same horizon.
    const horizon = rowA.horizon ?? rowA.months;
    if (horizon !== (rowB.horizon ?? rowB.months) || !Number.isInteger(horizon) || horizon < 1 || horizon > needs.periods.length) return false;
    const sum = (values: number[]): number => values.slice(0, horizon).reduce((total, value) => total + value, 0);
    if (slot.kind === "month") {
        const index = needs.periods.indexOf(slot.period);
        return index >= 0 && equals(gap.a, needs.a[index]!) && equals(gap.b, needs.b[index]!);
    }
    const totalA = sum(needs.a);
    const totalB = sum(needs.b);
    if (slot.kind === "total") return equals(gap.a, totalA) && equals(gap.b, totalB);
    if (rowA.total === null || rowB.total === null || normalizeValue(rowA.total) !== normalizeValue(totalA) || normalizeValue(rowB.total) !== normalizeValue(totalB)) return false;
    if (rowA.safety === undefined || rowA.stock === undefined || rowB.safety === undefined || rowB.stock === undefined) return false;
    // An open PO line without an exported outstanding quantity has no exact supply: the relation refuses it.
    const exact = facts.openPoA !== undefined && facts.openPoB !== undefined;
    if (!exact && facts.openPoSkus.has(gap.sku)) return false;
    // ID4 (rm-items): side A also subtracts its "Di QC" (exported `in_qc`, 0 when absent); side B counts the QC stock in its one live GOOD total.
    const recommendationA = Math.max(0, totalA + rowA.safety - rowA.stock - (facts.openPoA?.get(gap.sku) ?? 0) - (rowA.inQc ?? 0));
    const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
    return equals(gap.a, recommendationA) && equals(gap.b, recommendationB);
}

const wholeUnitFloor = (gap: Gap, facts: RelationFacts): boolean => wholeUnitRelation(gap, facts, false);

/** P (T24): a component with at least one recipe line of an FG item with "Rencanakan Pembelian" follows the netting of that item (`flaggedNet`). */
function flaggedItemComponent(gap: Gap, facts: RelationFacts): boolean {
    const lines = facts.linesB.get(gap.sku);
    if (lines === undefined || !lines.some((line) => facts.pairedFg.has(line.recipe))) return false;
    return wholeUnitRelation(gap, facts, true);
}

/** X3 on the totals (rm-items ID5): A total = sum of round(final A), B total = sum of max(0, round(gross A)) over the horizon of the row. */
function ownGrossTotals(sku: string, a: RmFacts, b: RmFacts, facts: RelationFacts): boolean {
    const months = facts.fgA.get(sku);
    const horizon = a.horizon ?? a.months;
    if (months === undefined || a.total === null || b.total === null || horizon !== (b.horizon ?? b.months)) return false;
    const entries = [...months.values()].slice(0, horizon);
    if (entries.length !== horizon || entries.some((entry) => entry.final === null || entry.gross === null)) return false;
    const totalA = entries.reduce((sum, entry) => sum + Math.round(entry.final!), 0);
    const totalB = entries.reduce((sum, entry) => sum + Math.max(0, Math.round(entry.gross!)), 0);
    return equals(normalizeValue(a.total), totalA) && equals(normalizeValue(b.total), totalB);
}

/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO - Di QC (side A, ID4)). Null when a field is missing. */
function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0) - (row.inQc ?? 0));
}

/**
 * R (T24, rm-items ID5): a paired FG without `count_fg_stock_in_rm_planning` is planned itself on side B and counts its own item stock; side A planned
 * the paired RM with its own stock. Totals and safety are equal; the stock differs; each recommendation is recommendationOf of its side.
 */
function pairedOwnStockRecommendation(gap: Gap, facts: RelationFacts): boolean {
    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
    if (!facts.pairedFg.has(gap.sku) || facts.countFgStock.has(gap.sku)) return false;
    const a = facts.rmA.get(gap.sku);
    const b = facts.rmB.get(gap.sku);
    if (a === undefined || b === undefined || a.total === null || b.total === null || a.safety === undefined || b.safety === undefined) return false;
    // The side B row stock must be the exported GOOD item stock, so a wrong stock value of the API row stays a GAP.
    if (!close(a.safety, b.safety) || a.stock === b.stock || b.stock === undefined || !close(b.stock, facts.stockB.get(gap.sku) ?? 0)) return false;
    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && matchesExpected(gap.a, expectedA) && matchesExpected(gap.b, expectedB);
}

/**
 * S (T24, rm-items ID10, BR24): a paired FG whose side A status is neither ACTIVE nor FAVOURITE. Side A skipped its FG issuance (the self line of an
 * FG outside the BOM statuses); side B counts the item's own issuance. B safety - A safety = the side B issuance of the W months before the first
 * planning month / W (W = the safety window of the side B settings). Totals and stock are equal; each recommendation is recommendationOf of its side.
 */
function ownIssuanceSafety(gap: Gap, facts: RelationFacts): boolean {
    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
    const status = facts.statusA.get(gap.sku);
    if (!facts.pairedFg.has(gap.sku) || status === undefined || status === "ACTIVE" || status === "FAVOURITE" || facts.othersB.get(gap.sku) === true) return false;
    const a = facts.rmA.get(gap.sku);
    const b = facts.rmB.get(gap.sku);
    const window = facts.settingsB?.safety_window_months;
    if (a === undefined || b === undefined || window === undefined || b.firstPeriod === undefined || a.safety === undefined || b.safety === undefined) return false;
    if (a.total === null || b.total === null || normalizeValue(a.total) !== normalizeValue(b.total) || a.stock !== b.stock) return false;
    const [year, month] = b.firstPeriod.split("-").map(Number) as [number, number];
    let issued = 0;
    for (let back = 1; back <= window; back += 1) {
        const index = year * 12 + (month - 1) - back;
        issued += facts.issuanceB.get(gap.sku)?.get(periodOf(Math.floor(index / 12), (index % 12) + 1)) ?? 0;
    }
    if (!close(b.safety - a.safety, issued / window)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && matchesExpected(gap.a, expectedA) && matchesExpected(gap.b, expectedB);
}

/**
 * C (T29, rm-items ID11, BR9, Q38, Q41): `main` plans an RM with the stock of the current month only; items plan it with the carried balance. Totals and safety
 * are equal; the side B row stock is the exported GOOD item stock and is larger than the side A stock; each recommendation is recommendationOf of its side.
 * The open PO is equal on both sides, and the stock gain less Di QC equals the side A carried-only stock (export field `carried_only_stock`), so no other cause hides.
 * Paired or not: it needs no paired FG. A missing fact (stock, safety, open PO) refuses the relation.
 */
/** Equal to the cent: both values round to the same hundredth (the exports hold two decimals). */
const sameCents = (left: number, right: number): boolean => Number.isFinite(left) && Number.isFinite(right) && Math.round(left * 100) === Math.round(right * 100);

function carriedStockRecommendation(gap: Gap, facts: RelationFacts): boolean {
    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
    const a = facts.rmA.get(gap.sku);
    const b = facts.rmB.get(gap.sku);
    if (a === undefined || b === undefined || a.total === null || b.total === null || a.safety === undefined || b.safety === undefined) return false;
    if (a.stock === undefined || b.stock === undefined || normalizeValue(a.total) !== normalizeValue(b.total) || !close(a.safety, b.safety)) return false;
    // The side B row stock must be the exported GOOD item stock, so a wrong stock value of the API row stays a GAP.
    if (!close(b.stock, facts.stockB.get(gap.sku) ?? 0) || !(b.stock > a.stock)) return false;
    // The only cause of the stock gain is the carried-only stock (and Di QC), and the open PO is equal on both sides: any other cause keeps the GAP.
    if (facts.openPoA === undefined || facts.openPoB === undefined || facts.carriedOnlyA === undefined) return false;
    // The factors are exported with two decimals: compare them exact to the cent, so a 1-cent difference keeps the GAP (CODE review r4).
    if (!sameCents(facts.openPoA.get(gap.sku) ?? 0, facts.openPoB.get(gap.sku) ?? 0)) return false;
    if (!sameCents(b.stock - a.stock - (a.inQc ?? 0), facts.carriedOnlyA.get(gap.sku) ?? 0)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && matchesExpected(gap.a, expectedA) && matchesExpected(gap.b, expectedB);
}

/** ID3 (T24, data.md ID3, BR5): one item category per name, compared case-insensitive after trim; the side B name is one of the merged spellings. */
function categoryCaseMerge(gap: Gap): boolean {
    if (gap.group !== "master" || gap.field !== "category" || gap.kind !== "changed" || gap.a === null || gap.b === null) return false;
    return gap.a !== gap.b && gap.a.trim().toLowerCase() === gap.b.trim().toLowerCase();
}

/** X3: a paired FG item is planned itself. Need A = round(final A); need B = max(0, round(gross A)); total = the sum over the months. */
function ownGrossPairedFg(gap: Gap, facts: RelationFacts): boolean {
    const slot = slotOf(gap);
    const months = facts.fgA.get(gap.sku);
    if (slot === null || slot.kind === "recommendation" || gap.group !== "bom_need" || !facts.pairedFg.has(gap.sku) || months === undefined) return false;
    const entries = slot.kind === "month" ? [months.get(slot.period)] : [...months.values()];
    if (entries.length === 0 || entries.some((entry) => entry === undefined || entry.final === null || entry.gross === null)) return false;
    const finals = entries.reduce((sum, entry) => sum + Math.round(entry!.final!), 0);
    const grosses = entries.reduce((sum, entry) => sum + Math.max(0, Math.round(entry!.gross!)), 0);
    return equals(gap.a, finals) && equals(gap.b, grosses);
}

/** The side A gross forecast allocated against the merged GOOD stock of the paired FG item (data.md ID7): the final forecast per period. */
function pairedAllocation(sku: string, facts: RelationFacts): Map<string, number> | null {
    const months = facts.fgA.get(sku);
    if (months === undefined) return null;
    const periods = [...months.keys()];
    const gross: number[] = [];
    for (const period of periods) {
        const value = months.get(period)!.gross;
        if (value === null) return null;
        gross.push(value);
    }
    const { final } = allocateStock(gross, facts.stockA.get(sku) ?? 0, []);
    return new Map(periods.map((period, index) => [period, final[index]!]));
}

/** X2: the side B final forecast of a paired FG equals the allocation of the gross forecast against the stock that holds the paired RM stock. */
function allocationWithPairedStock(gap: Gap, facts: RelationFacts): boolean {
    if (gap.group !== "fg_forecast" || gap.field !== "final_forecast" || gap.kind !== "changed" || gap.period === null || gap.b === null) return false;
    if (!facts.pairedFg.has(gap.sku)) return false;
    const expected = pairedAllocation(gap.sku, facts)?.get(gap.period);
    return expected !== undefined && close(expected, num(gap.b));
}

/**
 * X4: a component of paired FGs. Need A = sum of floor(round(final A) x line quantity); need B = sum of round(final B) x line quantity.
 * Every line FG whose final forecast differs between the sides must be a paired FG that obeys X2.
 */
function followsPairedAllocation(gap: Gap, facts: RelationFacts): boolean {
    const slot = slotOf(gap);
    const lines = facts.linesA.get(gap.sku);
    if (slot === null || slot.kind === "recommendation" || gap.group !== "bom_need" || lines === undefined || lines.length === 0 || lines.some((line) => line.useSize)) return false;
    const first = facts.fgA.get(lines[0]!.fg);
    if (first === undefined) return false;
    const periods = slot.kind === "month" ? [slot.period] : [...first.keys()];
    let needA = 0;
    let needB = 0;
    let changed = false;
    for (const line of lines) {
        const monthsA = facts.fgA.get(line.fg);
        const monthsB = facts.fgB.get(line.fg);
        if (monthsA === undefined || monthsB === undefined) return false;
        const allocation = facts.pairedFg.has(line.fg) ? pairedAllocation(line.fg, facts) : null;
        for (const period of periods) {
            const finalA = monthsA.get(period)?.final;
            const finalB = monthsB.get(period)?.final;
            if (finalA === null || finalA === undefined || finalB === null || finalB === undefined) return false;
            if (Math.round(finalA) !== Math.round(finalB)) {
                if (allocation === null || !close(allocation.get(period) ?? Number.NaN, finalB)) return false;
                changed = true;
            }
            needA += Math.floor(Math.round(finalA) * line.quantity + 1e-9);
            needB += Math.round(finalB) * line.quantity;
        }
    }
    return changed && close(needA, num(gap.a)) && close(needB, num(gap.b));
}

/**
 * X6: a Kertas Tester member. A = whole anchor units of the Base (ceil(base / yield) x yield).
 * B = max(0, base - (safety A - safety B) - (stock B - stock A)): the group safety, the standard safety, and the stock basis differ (ID3, ID4).
 */
function anchorMemberRecommendation(gap: Gap, facts: RelationFacts): boolean {
    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
    const a = facts.rmA.get(gap.sku);
    const b = facts.rmB.get(gap.sku);
    if (a === undefined || b === undefined || a.base === undefined || a.yield === undefined || a.yield <= 0) return false;
    if (a.safety === undefined || b.safety === undefined || a.stock === undefined || b.stock === undefined) return false;
    const expectedA = Math.ceil(a.base / a.yield - 1e-9) * a.yield;
    const expectedB = Math.max(0, a.base - (a.safety - b.safety) - (b.stock - a.stock));
    return close(expectedA, num(gap.a)) && close(expectedB, num(gap.b));
}

/**
 * Y3: side B is 0 while side A is above 0, and the issuance of the recipe items that use the component, times the line quantity, is 0
 * for the month (need) or for every month (total, recommendation). The need of the component follows the issuance, not the FG Forecast.
 */
function needFromIssuance(gap: Gap, facts: RelationFacts): boolean {
    const slot = slotOf(gap);
    const lines = facts.linesB.get(gap.sku);
    if (slot === null || lines === undefined || lines.length === 0 || gap.b !== "0" || !(num(gap.a) > 0)) return false;
    // S12e BR27: Y3 is the Kertas Absorb class only: the anchor of an anchor member, or an RM SKU with the KA prefix.
    if (!isKertasAbsorb(gap.sku, facts)) return false;
    let expected = 0;
    for (const line of lines) {
        const months = facts.issuanceB.get(line.recipe);
        if (months === undefined) continue;
        if (slot.kind === "month") expected += (months.get(slot.period) ?? 0) * line.quantity;
        else for (const value of months.values()) expected += value * line.quantity;
    }
    return Math.abs(expected) < 0.005;
}

/** S12e BR27: a Kertas Absorb SKU is the anchor of a member row of the side A export, or an RM SKU with the `KA-` prefix. */
function isKertasAbsorb(sku: string, facts: RelationFacts): boolean {
    if (sku.startsWith(KERTAS_TESTER_SKU_PREFIXES.RM)) return true;
    for (const member of facts.anchorMembers.values()) if (member.anchor === sku) return true;
    return false;
}

/**
 * Q32: a KT member of an anchor group (side A lists its yield) in RM Issuance mode. Side A forced the BOM path (need above 0);
 * side B is 0 and the own issuance of the item, summed over the month (need) or over every month (total, recommendation), is 0.
 * Production runs the FG Forecast mode, so the rule stays until KT issuance exists.
 */
function anchorMemberOwnIssuance(gap: Gap, facts: RelationFacts): boolean {
    const slot = slotOf(gap);
    if (slot === null || gap.b !== "0" || !(num(gap.a) > 0)) return false;
    if (facts.rmA.get(gap.sku)?.yield === undefined) return false;
    const months = facts.issuanceB.get(gap.sku);
    let own = 0;
    if (months !== undefined) {
        if (slot.kind === "month") own = months.get(slot.period) ?? 0;
        else for (const value of months.values()) own += value;
    }
    return Math.abs(own) < 0.005;
}

/**
 * Z1 (Q30, T8h): the recipe line of an anchor member to its KA. Side B stores 1 piece in the KA piece unit, whatever side A holds (1 / yield sheets,
 * rounded by the legacy screen, or a data error such as KTP-PEL 0.001724 with yield 240). No SKU list: the line must go to the anchor of the member
 * (`anchor_members`; for an export made before T8g, the SKU needs a yield on its RM result row). The rule lists each removed line with both values.
 */
function anchorMemberLineUnit(gap: Gap, facts: RelationFacts): boolean {
    if (gap.group !== "recipe_lines" || gap.field !== "quantity" || gap.kind !== "changed" || gap.b !== "1" || !gap.key.startsWith("component_sku=")) return false;
    const component = gap.key.slice("component_sku=".length);
    const member = facts.anchorMembers.get(gap.sku);
    if (member !== undefined && member.anchor !== component) return false;
    // T8h (Q30): side B quantity 1 in the piece unit is intended whatever side A holds (KTP-PEL 0.001724); the report lists each corrected line.
    return member !== undefined || (facts.rmA.get(gap.sku)?.yield ?? 0) > 0;
}

/** One cover step of BR8 (A): stock plus open PO cover the months before the horizon, then the safety, then the later months. Returns the uncovered need per month. */
function coverMemberNeed(need: readonly number[], safety: number, available: number, horizon: number): number[] {
    let remaining = Math.max(0, available);
    const take = (value: number): number => {
        const covered = Math.min(remaining, Math.max(0, value));
        remaining -= covered;
        return Math.max(0, value) - covered;
    };
    const uncovered = need.map(() => 0);
    need.forEach((value, index) => { if (index < horizon) uncovered[index] = take(value); });
    take(safety);
    need.forEach((value, index) => { if (index >= horizon) uncovered[index] = take(value); });
    return uncovered;
}

/** KG of the anchor per month on each side, rebuilt from the member facts; null when a fact is missing. */
function anchorNeeds(anchor: string, facts: RelationFacts): { a: number[]; b: number[] } | null {
    const members = [...facts.anchorMembers].filter(([, member]) => member.anchor === anchor);
    if (members.length === 0) return null;
    let periods: string[] | null = null;
    let a: number[] = [];
    let b: number[] = [];
    for (const [sku, member] of members) {
        const forecast = facts.fgA.get(sku);
        if (forecast === undefined) continue; // no forecast row: no need, no sheets
        periods ??= [...forecast.keys()];
        if (a.length === 0) { a = periods.map(() => 0); b = periods.map(() => 0); }
        const gross: number[] = [];
        for (const period of periods) {
            const value = forecast.get(period)?.gross;
            if (value === null || value === undefined) return null;
            gross.push(Math.max(0, value));
        }
        const rowA = facts.rmA.get(sku);
        const rowB = facts.rmB.get(sku);
        if (rowA?.stock === undefined || rowA.safety === undefined || rowB?.stock === undefined) return null;
        const exact = facts.openPoA !== undefined && facts.openPoB !== undefined;
        if (!exact && facts.openPoSkus.has(sku)) return null;
        // T8h: the open PO of the member is supply on both sides (Q31): A covers with stock + open PO, B allocates against the live stock + open PO.
        const uncoveredA = coverMemberNeed(gross, rowA.safety, rowA.stock + (facts.openPoA?.get(sku) ?? 0), MEMBER_COVER_HORIZON);
        const netB = allocateStock(gross, rowB.stock + (facts.openPoB?.get(sku) ?? 0), []).final;
        periods.forEach((_, index) => {
            a[index] = a[index]! + (uncoveredA[index]! / member.yield) * member.kg;
            b[index] = b[index]! + (netB[index]! / member.yield) * member.kg;
        });
    }
    return periods === null ? null : { a, b };
}

/**
 * KA need under X2 and X6 (data.md ID7, rm-items ID3): A is the cover order of the member stock (FG stock only), the member safety, and the later
 * months; B is the allocation of the gross forecast against the merged GOOD stock, no member safety. Each month, and the total, is the sheets
 * (uncovered ÷ yield) times the KG per sheet. Both values of the GAP must equal the rebuilt values, so a member fact that is missing, a member with an
 * open PO (its outstanding quantity is not in the export), or a difference that the stock and safety do not give, leaves the GAP in the report.
 */
function anchorNeedFromMemberStock(gap: Gap, facts: RelationFacts): boolean {
    const slot = slotOf(gap);
    if (slot === null || slot.kind === "recommendation") return false;
    const needs = anchorNeeds(gap.sku, facts);
    if (needs === null) return false;
    const pick = (values: number[]): number | null => {
        if (slot.kind === "total") return values.reduce((sum, value) => sum + value, 0);
        const index = periodIndex(gap.sku, slot.period, facts);
        return index < 0 ? null : (values[index] ?? null);
    };
    const expectedA = pick(needs.a);
    const expectedB = pick(needs.b);
    // ID6: side A rounds each month to 2 decimals, so its total sums rounded months; B is not rounded.
    const toleranceA = slot.kind === "total" ? TOLERANCE + 0.005 * needs.a.length : TOLERANCE;
    return expectedA !== null && expectedB !== null && Math.abs(expectedA - num(gap.a)) <= toleranceA && close(expectedB, num(gap.b));
}

/** Position of a period in the forecast months of the first member of the anchor. */
function periodIndex(anchor: string, period: string, facts: RelationFacts): number {
    for (const [sku, member] of facts.anchorMembers) {
        if (member.anchor !== anchor) continue;
        const forecast = facts.fgA.get(sku);
        if (forecast !== undefined) return [...forecast.keys()].indexOf(period);
    }
    return -1;
}

/**
 * KA recommendation: need total + safety - anchor stock, never below 0, on each side (safety A is the group safety, safety B is 0: ID3). It holds only when
 * the totals of both sides follow from the member stock, so a total that no relation explains keeps its recommendation GAP, too.
 */
function anchorRecommendationFromMemberStock(gap: Gap, facts: RelationFacts): boolean {
    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
    const a = facts.rmA.get(gap.sku);
    const b = facts.rmB.get(gap.sku);
    const needs = anchorNeeds(gap.sku, facts);
    if (a === undefined || b === undefined || needs === null) return false;
    if (a.total === null || b.total === null || a.safety === undefined || b.safety === undefined || a.anchorStock === undefined || b.anchorStock === undefined) return false;
    const totalA = needs.a.reduce((sum, value) => sum + value, 0);
    const totalB = needs.b.reduce((sum, value) => sum + value, 0);
    const toleranceA = TOLERANCE + 0.005 * needs.a.length; // ID6: the side A total sums months rounded to 2 decimals
    if (Math.abs(totalA - a.total) > toleranceA || !close(totalB, b.total)) return false;
    return Math.abs(Math.max(0, a.total + a.safety - a.anchorStock) - num(gap.a)) <= toleranceA && close(Math.max(0, b.total + b.safety - b.anchorStock), num(gap.b));
}

const CHECKS: Record<Relation, (gap: Gap, facts: RelationFacts) => boolean> = {
    anchor_member_line_unit: anchorMemberLineUnit,
    anchor_need_from_member_stock: anchorNeedFromMemberStock,
    anchor_recommendation_from_member_stock: anchorRecommendationFromMemberStock,
    whole_unit_floor: wholeUnitFloor,
    flagged_item_component: flaggedItemComponent,
    paired_own_stock_recommendation: pairedOwnStockRecommendation,
    own_issuance_safety: ownIssuanceSafety,
    carried_stock_recommendation: carriedStockRecommendation,
    category_case_merge: (gap) => categoryCaseMerge(gap),
    own_gross_paired_fg: ownGrossPairedFg,
    allocation_with_paired_stock: allocationWithPairedStock,
    follows_paired_allocation: followsPairedAllocation,
    anchor_member_recommendation: anchorMemberRecommendation,
    need_from_issuance: needFromIssuance,
    anchor_member_own_issuance: anchorMemberOwnIssuance,
};

/** A GAP obeys a relation only with facts; without them (no context) it never does. */
export function obeysRelation(relation: Relation, gap: Gap, facts: RelationFacts | undefined): boolean {
    return facts !== undefined && CHECKS[relation](gap, facts);
}
