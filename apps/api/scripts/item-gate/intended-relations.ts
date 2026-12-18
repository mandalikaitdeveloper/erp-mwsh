import { allocateStock } from "../../src/lib/planning/forecast.stock-allocation.utils.js";
import { normalizeValue, type Gap } from "./compare.js";
import type { DataRow } from "./export-data.js";
import type { FgResultRow, RmResultRow } from "./export-results.js";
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
 */
export const RELATIONS = [
    "whole_unit_floor", "own_gross_paired_fg", "allocation_with_paired_stock", "follows_paired_allocation", "anchor_member_recommendation", "need_from_issuance",
    "anchor_member_own_issuance",
] as const;
export type Relation = (typeof RELATIONS)[number];

/** Months of safety stock that the recommendation adds to the horizon (the default safety window of Forecast Settings). */
export const SAFETY_WINDOW_MONTHS = 4;
/** A result value has two decimals: the allocation relations accept a difference below one hundredth plus float noise. */
const TOLERANCE = 0.011;

type FgMonthFacts = { gross: number | null; final: number | null };
type FgFacts = ReadonlyMap<string, FgMonthFacts>;
type RmFacts = { months: number; safety?: number; stock?: number; base?: number; yield?: number };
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
    linesB: ReadonlyMap<string, readonly { recipe: string; quantity: number }[]>;
    /** Side B issuance per SKU and period (all channels). */
    issuanceB: ReadonlyMap<string, ReadonlyMap<string, number>>;
};

const periodOf = (year: number, month: number): string => `${year}-${String(month).padStart(2, "0")}`;

function fgFacts(rows: readonly FgResultRow[], rename: (sku: string) => string): Map<string, FgFacts> {
    return new Map(rows.map((row) => [rename(row.sku), new Map(row.monthly.map((entry) => [periodOf(entry.year, entry.month), { gross: entry.gross_forecast, final: entry.final_forecast }]))]));
}

function rmFacts(rows: readonly RmResultRow[], rename: (row: RmResultRow) => string): Map<string, RmFacts> {
    return new Map(rows.map((row) => [rename(row), {
        months: row.monthly.length,
        ...(row.safety_stock !== undefined ? { safety: row.safety_stock } : {}),
        ...(row.stock !== undefined ? { stock: row.stock } : {}),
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
    const linesB = new Map<string, { recipe: string; quantity: number }[]>();
    for (const row of b.data.recipe_lines) pushTo(linesB, text(row, "component_sku"), { recipe: text(row, "sku"), quantity: Number(row.quantity) });
    const issuanceB = new Map<string, Map<string, number>>();
    for (const row of b.data.issuance) {
        const months = issuanceB.get(text(row, "sku")) ?? new Map<string, number>();
        const period = periodOf(Number(row.year), Number(row.month));
        months.set(period, (months.get(period) ?? 0) + Number(row.qty));
        issuanceB.set(text(row, "sku"), months);
    }
    return {
        pairedFg: pairedFgSkus,
        fgA: fgFacts([...a.results.fg, ...(a.results.fg_others ?? [])], renameFg),
        fgB: fgFacts([...b.results.fg, ...(b.results.fg_others ?? [])], (sku) => sku),
        stockA, linesA, linesB, issuanceB,
        rmA: rmFacts(a.results.rm, (row) => renameSku(skuMapping, row.sku, "RM", row.src_id)),
        rmB: rmFacts(b.results.rm, (row) => row.sku),
    };
}

const num = (value: string | null): number => (value === null ? Number.NaN : Number(value));
const close = (left: number, right: number): boolean => Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) <= TOLERANCE;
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

/** X1: side A is a whole number; side B is above it by less than the lines of the component times the months the value spans. */
function wholeUnitFloor(gap: Gap, facts: RelationFacts): boolean {
    const slot = slotOf(gap);
    const lines = facts.linesA.get(gap.sku)?.length ?? 0;
    const months = facts.rmA.get(gap.sku)?.months;
    if (slot === null || lines === 0 || months === undefined) return false;
    const span = slot.kind === "month" ? 1 : slot.kind === "total" ? months : months + SAFETY_WINDOW_MONTHS;
    const valueA = num(gap.a);
    const difference = num(gap.b) - valueA;
    return Number.isInteger(valueA) && difference > 0 && difference < lines * span;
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
    let expected = 0;
    for (const line of lines) {
        const months = facts.issuanceB.get(line.recipe);
        if (months === undefined) continue;
        if (slot.kind === "month") expected += (months.get(slot.period) ?? 0) * line.quantity;
        else for (const value of months.values()) expected += value * line.quantity;
    }
    return Math.abs(expected) < 0.005;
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

const CHECKS: Record<Relation, (gap: Gap, facts: RelationFacts) => boolean> = {
    whole_unit_floor: wholeUnitFloor,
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
