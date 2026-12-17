import { readFile } from "node:fs/promises";
import { z } from "zod";
import { ArgsError } from "./args.js";
import { DATA_GROUPS } from "./export-data.js";
import { RESULT_KINDS, type Gap } from "./compare.js";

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
});

const DifferenceSchema = z.strictObject({ id: z.string().min(1), area: z.string().min(1), rule: RuleSchema, note: z.string().optional() });
const FileSchema = z.strictObject({ notes: z.string().optional(), differences: z.array(DifferenceSchema) });

export type IntendedRule = z.infer<typeof RuleSchema>;
export type IntendedDifference = { id: string; area: string; rule: IntendedRule; source: string };
export type AppliedDifference = { id: string; area: string; count: number };

/** Intended differences of S12 (data.md §8 ID1–ID6); the tool applies this file on every run. */
export const DEFAULT_INTENDED_PATH = new URL("./intended-s12.json", import.meta.url);

/** Reads one intended differences file. Throws `ArgsError` for bad JSON, a bad row, or a repeated ID. */
export function parseIntended(text: string, source: string): IntendedDifference[] {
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
    return parsed.data.differences.map((row) => ({ id: row.id, area: row.area, rule: row.rule, source }));
}

/** The S12 default file first, then each extra file of an earlier slice. */
export async function loadIntendedFiles(extraPaths: readonly string[]): Promise<IntendedDifference[]> {
    const rows = parseIntended(await readFile(DEFAULT_INTENDED_PATH, "utf8"), "intended-s12.json");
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

/** Facts that the exports hold and the rules use. `pairedFgSkus` are side B SKUs (the mapping is applied). */
export type IntendedContext = { pairedFgSkus?: ReadonlySet<string>; countFgStockSkus?: ReadonlySet<string> };

function matches(rule: IntendedRule, gap: Gap, context: IntendedContext): boolean {
    if (rule.group !== gap.group) return false;
    if (rule.field !== undefined && rule.field !== gap.field) return false;
    if (rule.kind !== undefined && rule.kind !== gap.kind) return false;
    if (rule.skus !== undefined && !rule.skus.includes(gap.sku)) return false;
    if (rule.paired_fg === true && context.pairedFgSkus?.has(gap.sku) !== true) return false;
    if (rule.count_fg_stock === true && context.countFgStockSkus?.has(gap.sku) !== true) return false;
    if (rule.a !== undefined && rule.a !== gap.a) return false;
    if (rule.b !== undefined && rule.b !== gap.b) return false;
    if (rule.self_line === true && gap.key !== `component_sku=${gap.sku}`) return false;
    return true;
}

/** Removes each GAP that the first matching row covers. `applied` counts the GAPs per row, rows with no match included. */
export function applyIntended(
    gaps: readonly Gap[], intended: readonly IntendedDifference[], context: IntendedContext = {},
): { gaps: Gap[]; applied: AppliedDifference[] } {
    const counts = new Map<IntendedDifference, number>(intended.map((row) => [row, 0]));
    const remaining: Gap[] = [];
    for (const gap of gaps) {
        const row = intended.find((candidate) => matches(candidate.rule, gap, context));
        if (row) counts.set(row, (counts.get(row) ?? 0) + 1);
        else remaining.push(gap);
    }
    return { gaps: remaining, applied: intended.map((row) => ({ id: row.id, area: row.area, count: counts.get(row) ?? 0 })) };
}
