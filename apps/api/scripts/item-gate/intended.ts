import { readFile } from "node:fs/promises";
import { z } from "zod";
import { ArgsError } from "./args.js";
import { DATA_GROUPS } from "./export-data.js";
import { normalizeValue, RESULT_KINDS, type Gap } from "./compare.js";
import { renameSku, supplierRowKey, type MappingValues, type SkuMapping } from "./mapping.js";
import { RELATIONS, buildRelationFacts, obeysRelation, type RelationFacts } from "./intended-relations.js";
import type { GateExport } from "./index.js";

/**
 * Intended differences (BR20, BR21, data.md §8). A file lists rows `{ id, area, rule }`. A GAP that matches a rule is
 * an intended difference and leaves the report. A rule must name its `group`; the other parts narrow the match, and a
 * GAP must meet every part the rule holds.
 */
const GROUPS = [...DATA_GROUPS, ...RESULT_KINDS] as [string, ...string[]];

const RuleSchema = z.strictObject({
    group: z.enum(GROUPS),
    field: z.string().min(1).optional(),
    kind: z.enum(["changed", "missing_in_a", "missing_in_b"]).optional(),
    /** Only these SKUs. An empty list matches no GAP. */
    skus: z.array(z.string().min(1)).optional(),
    /** Normalized side A and side B value, as the report prints them. */
    a: z.string().nullable().optional(),
    b: z.string().nullable().optional(),
    /** A recipe line whose component is its own SKU (ID6). */
    self_line: z.boolean().optional(),
    /** Only the FG SKUs that side A export lists in `paired_fg_skus` (ID1, ID6). */
    paired_fg: z.boolean().optional(),
    /** Only the FG SKUs that side A export lists in `count_fg_stock_skus` (ID1): live paired FGs with the stock flag on. */
    count_fg_stock: z.boolean().optional(),
    /**
     * Only a `bom_need` difference (side A minus side B) that equals the self-line contribution of the SKU and month
     * (ID6-BOM): self-line quantity times the side A FG Forecast, rounded as the compare step rounds.
     */
    self_line_contribution: z.boolean().optional(),
    /**
     * Only a difference that a row of the mapping file given to `compare --mapping` causes (ID7), and exactly that one:
     * `status` (master status PENDING to the mapped value), `lead_time` (suppliers lead_time equal to the mapped days or
     * empty), `preferred_supplier` (is_preferred false to true of the named supplier), `drop_supplier` (the dropped
     * supplier row missing on side B).
     */
    mapping_value: z.enum(["status", "lead_time", "preferred_supplier", "drop_supplier"]).optional(),
    /**
     * Only a difference whose side A and side B values obey the named value relation (T8, N2; `intended-relations.ts`).
     * A rule that changes a number names its relation, so another difference of the same SKU stays a GAP.
     */
    relation: z.enum(RELATIONS).optional(),
    /** The report lists each GAP that this rule removes, with both values (T8h: the corrected KT lines of Q30). */
    list_values: z.boolean().optional(),
});

/**
 * One row of an intended file. A row of the slice file names its doc row (`slice`, `doc_id`) and holds exactly one of:
 * a `rule`; `no_gap` with a `reason` (the doc row cannot cause a GAP, or the gate runs found none and a later GAP stays visible);
 * `covered_by` (the row of the S12 file that removes it).
 */
const DifferenceSchema = z.strictObject({
    id: z.string().min(1), area: z.string().min(1), rule: RuleSchema.optional(), note: z.string().optional(),
    slice: z.string().min(1).optional(), doc_id: z.string().regex(/^ID\d+$/).optional(),
    no_gap: z.boolean().optional(), reason: z.string().min(1).optional(), covered_by: z.string().min(1).optional(),
}).refine((row) => [row.rule !== undefined, row.no_gap === true, row.covered_by !== undefined].filter(Boolean).length === 1, "a row holds exactly one of rule, no_gap, covered_by")
    .refine((row) => row.no_gap !== true || row.reason !== undefined, "a no_gap row needs a reason");
const FileSchema = z.strictObject({ notes: z.string().optional(), differences: z.array(DifferenceSchema) });

export type IntendedRule = z.infer<typeof RuleSchema>;
export type IntendedDifference = { id: string; area: string; rule: IntendedRule; source: string };
export type IntendedEntry = z.infer<typeof DifferenceSchema>;
/** `removed` lists the GAPs of a rule with `list_values`, with both side values. */
export type RemovedValue = { sku: string; key: string; field: string; a: string | null; b: string | null };
export type AppliedDifference = { id: string; area: string; count: number; removed?: RemovedValue[] };

/** Intended differences of S12 (data.md §8 ID1–ID6); the tool applies this file on every run. */
export const DEFAULT_INTENDED_PATH = new URL("./intended-s12.json", import.meta.url);
/** Intended differences of the earlier slices (N4 docs), one entry per ID row; the tool applies this file on every run, too. */
export const SLICE_INTENDED_PATH = new URL("./intended-slices.json", import.meta.url);

/** Reads every row of one intended differences file, rules and no-GAP rows alike. Throws `ArgsError` for bad JSON, a bad row, or a repeated ID. */
export function parseIntendedEntries(text: string, source: string): IntendedEntry[] {
    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch {
        throw new ArgsError(`Berkas intended ${source} bukan JSON yang sah`);
    }
    const parsed = FileSchema.safeParse(json);
    if (!parsed.success) {
        const issue = parsed.error.issues[0]!;
        throw new ArgsError(`Berkas intended ${source} salah di ${issue.path.join(".") || "akar"}: ${issue.message}`);
    }
    const ids = new Set<string>();
    for (const row of parsed.data.differences) {
        if (ids.has(row.id)) throw new ArgsError(`Berkas intended ${source} punya ID ganda: ${row.id}`);
        ids.add(row.id);
    }
    return parsed.data.differences;
}

/** Reads one intended differences file; only the rows that hold a rule can remove a GAP. */
export function parseIntended(text: string, source: string): IntendedDifference[] {
    return parseIntendedEntries(text, source).flatMap((row) => (row.rule === undefined ? [] : [{ id: row.id, area: row.area, rule: row.rule, source }]));
}

/** The S12 file first, then the slice file, then each extra file given on the command line. */
export async function loadIntendedFiles(extraPaths: readonly string[]): Promise<IntendedDifference[]> {
    const rows = parseIntended(await readFile(DEFAULT_INTENDED_PATH, "utf8"), "intended-s12.json");
    rows.push(...parseIntended(await readFile(SLICE_INTENDED_PATH, "utf8"), "intended-slices.json"));
    for (const path of extraPaths) {
        try {
            rows.push(...parseIntended(await readFile(path, "utf8"), path));
        } catch (error) {
            if (error instanceof ArgsError) throw error;
            throw new ArgsError(`Berkas intended ${path} tidak bisa dibaca`);
        }
    }
    return rows;
}

/** Key of the total row in a contribution map; the other keys are periods (`YYYY-MM`). */
export const TOTAL_PERIOD = "total";

/** Self-line contribution to the BOM need: side B SKU → period (or `total`) → quantity. */
export type SelfLineContribution = ReadonlyMap<string, ReadonlyMap<string, number>>;

/** Facts that the exports hold and the rules use. SKU sets and maps hold side B SKUs (the mapping is applied). */
export type IntendedContext = {
    pairedFgSkus?: ReadonlySet<string>; countFgStockSkus?: ReadonlySet<string>; selfLineContribution?: SelfLineContribution;
    /** The values that the mapping file sets (ID7); absent without `--mapping`. */
    mappingValues?: MappingValues;
    /** The facts of the value relations (T8): forecasts, stock, recipe lines, and planning inputs of both exports. */
    relations?: RelationFacts;
};

/** The context of every rule, from the two exports (and the mapping of `compare --mapping`). SKU keys are side B SKUs. */
export function buildIntendedContext(a: GateExport, b: GateExport, skuMapping: SkuMapping = new Map(), mappingValues?: MappingValues): IntendedContext {
    // The paired FG SKUs are side A FG codes; a GAP carries the side B SKU, so they pass the FG mapping rows too.
    const pairedFgSkus = new Set((a.paired_fg_skus ?? []).map((sku) => renameSku(skuMapping, sku, "FG", null)));
    // A PAIR row of the mapping file is a pair too (Q42); its FG SKU is a side B SKU already.
    for (const sku of mappingValues?.pairedFgSkus ?? []) pairedFgSkus.add(sku);
    const countFgStockSkus = new Set((a.count_fg_stock_skus ?? []).map((sku) => renameSku(skuMapping, sku, "FG", null)));
    return {
        pairedFgSkus, countFgStockSkus, selfLineContribution: selfLineContributions(a, skuMapping),
        relations: buildRelationFacts(a, b, skuMapping, pairedFgSkus),
        ...(mappingValues !== undefined ? { mappingValues } : {}),
    };
}

/** The GAP that one mapping row causes (ID7). Each kind names the exact field, kind, and value; nothing else matches. */
function isMappingValue(kind: NonNullable<IntendedRule["mapping_value"]>, gap: Gap, context: IntendedContext): boolean {
    const values = context.mappingValues;
    if (values === undefined) return false;
    const supplierKey = (): string | null => {
        const prefix = "supplier_code=";
        return gap.group === "suppliers" && gap.key.startsWith(prefix) ? supplierRowKey(gap.sku, gap.key.slice(prefix.length)) : null;
    };
    switch (kind) {
        case "status": {
            if (gap.group !== "master" || gap.field !== "status" || gap.kind !== "changed") return false;
            const mapped = values.status.get(gap.sku);
            return mapped !== undefined && gap.a === "PENDING" && gap.b === mapped;
        }
        case "lead_time": {
            const key = supplierKey();
            if (key === null || gap.field !== "lead_time" || gap.kind !== "changed" || !values.leadTime.has(key)) return false;
            return gap.b === values.leadTime.get(key);
        }
        case "preferred_supplier": {
            const key = supplierKey();
            return key !== null && gap.field === "is_preferred" && gap.kind === "changed" && gap.a === "false" && gap.b === "true" && values.preferred.has(key);
        }
        case "drop_supplier": {
            const key = supplierKey();
            return key !== null && gap.field === "(row)" && gap.kind === "missing_in_b" && values.drop.has(key);
        }
    }
}

/**
 * What the self line adds to the side A BOM need (data.md §8 ID6): per SKU, the summed quantity of its recipe lines whose
 * component is the SKU itself (the paired RM of the recipe's own FG, T12) times the side A FG Forecast of each month.
 * A SKU without a self line, and a month without a forecast, have no entry. `total` is the sum over the months.
 */
export function selfLineContributions(a: GateExport, skuMapping: SkuMapping = new Map()): SelfLineContribution {
    // A self line belongs to an FG recipe, and its forecast row is an FG row: only FG mapping rows rename them.
    const rename = (sku: string): string => renameSku(skuMapping, sku, "FG", null);
    const quantities = new Map<string, number>();
    for (const row of a.data.recipe_lines) {
        if (typeof row.sku !== "string" || row.component_sku !== row.sku) continue;
        quantities.set(rename(row.sku), (quantities.get(rename(row.sku)) ?? 0) + Number(row.quantity));
    }
    const result = new Map<string, Map<string, number>>();
    for (const row of a.results.fg) {
        const quantity = quantities.get(rename(row.sku));
        if (quantity === undefined) continue;
        const months = result.get(rename(row.sku)) ?? new Map<string, number>();
        let total = months.get(TOTAL_PERIOD) ?? 0;
        for (const entry of row.monthly) {
            if (entry.final_forecast === null) continue;
            const contribution = quantity * entry.final_forecast;
            months.set(`${entry.year}-${String(entry.month).padStart(2, "0")}`, contribution);
            total += contribution;
        }
        months.set(TOTAL_PERIOD, total);
        result.set(rename(row.sku), months);
    }
    return result;
}

/** A `bom_need` change whose side A minus side B value equals the self-line contribution of its SKU and month (ID6-BOM). */
function isSelfLineContribution(gap: Gap, context: IntendedContext): boolean {
    if (gap.group !== "bom_need" || gap.kind !== "changed" || gap.a === null || gap.b === null) return false;
    const isTotal = gap.field === "total_need" && gap.period === null;
    if (!isTotal && !(gap.field === "effective_need" && gap.period !== null)) return false;
    const expected = context.selfLineContribution?.get(gap.sku)?.get(isTotal ? TOTAL_PERIOD : gap.period!);
    if (expected === undefined) return false;
    const difference = Number(gap.a) - Number(gap.b);
    // The same rounding as the compare step, so a boundary value such as 1.005 cannot round two ways.
    return Number.isFinite(difference) && normalizeValue(difference) === normalizeValue(expected);
}

function matches(rule: IntendedRule, gap: Gap, context: IntendedContext): boolean {
    if (rule.group !== gap.group) return false;
    if (rule.field !== undefined && rule.field !== gap.field) return false;
    if (rule.kind !== undefined && rule.kind !== gap.kind) return false;
    if (rule.skus !== undefined && !rule.skus.includes(gap.sku)) return false;
    if (rule.paired_fg === true && context.pairedFgSkus?.has(gap.sku) !== true) return false;
    if (rule.count_fg_stock === true && context.countFgStockSkus?.has(gap.sku) !== true) return false;
    if (rule.self_line_contribution === true && !isSelfLineContribution(gap, context)) return false;
    if (rule.mapping_value !== undefined && !isMappingValue(rule.mapping_value, gap, context)) return false;
    if (rule.relation !== undefined && !obeysRelation(rule.relation, gap, context.relations)) return false;
    if (rule.a !== undefined && rule.a !== gap.a) return false;
    if (rule.b !== undefined && rule.b !== gap.b) return false;
    if (rule.self_line === true && gap.key !== `component_sku=${gap.sku}`) return false;
    return true;
}

/** A removed GAP that obeys two or more rows (S12e BR27): the report names every row for it. */
export type MultiRuleGap = { gap: Gap; rules: string[] };

/**
 * Removes each GAP that a row covers. S12e BR27: `applied` counts, per row, every GAP that obeys the row (rows with no match
 * included), so a GAP that obeys two rows counts in both; `multiRule` lists those GAPs with the ids of all their rows. A GAP
 * leaves the remaining list once.
 */
export function applyIntended(
    gaps: readonly Gap[], intended: readonly IntendedDifference[], context: IntendedContext = {},
): { gaps: Gap[]; applied: AppliedDifference[]; multiRule: MultiRuleGap[] } {
    const counts = new Map<IntendedDifference, number>(intended.map((row) => [row, 0]));
    const removed = new Map<IntendedDifference, RemovedValue[]>();
    const remaining: Gap[] = [];
    const multiRule: MultiRuleGap[] = [];
    for (const gap of gaps) {
        const rows = intended.filter((candidate) => matches(candidate.rule, gap, context));
        if (rows.length === 0) {
            remaining.push(gap);
            continue;
        }
        for (const row of rows) {
            counts.set(row, (counts.get(row) ?? 0) + 1);
            if (row.rule.list_values === true) removed.set(row, [...(removed.get(row) ?? []), { sku: gap.sku, key: gap.key, field: gap.field, a: gap.a, b: gap.b }]);
        }
        if (rows.length > 1) multiRule.push({ gap, rules: rows.map((row) => row.id) });
    }
    return {
        gaps: remaining,
        applied: intended.map((row) => ({ id: row.id, area: row.area, count: counts.get(row) ?? 0, ...(removed.has(row) ? { removed: removed.get(row)! } : {}) })),
        multiRule,
    };
}
