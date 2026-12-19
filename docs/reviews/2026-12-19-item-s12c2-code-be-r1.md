# CODE review r1 — item S12c-2 be (T24)

Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only`, 6 parallel slices of at most 140 diff lines. Reviewed commit: `97b5201cf` (diff `0af75e63a..97b5201cf`).

## Slice 1

```text
Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [what you checked]
Limitations: [what you could not check]

codex
Saya akan membaca slice penuh terlebih dahulu, lalu memeriksa implementasi dan tes pada berkas yang berubah. Saya tidak akan mengubah berkas atau menjalankan tes.
exec
/bin/zsh -lc 'cat /tmp/item-s12c2/review/code-slice-0' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
diff --git a/apps/api/scripts/item-gate/export-results.ts b/apps/api/scripts/item-gate/export-results.ts
index 2257be32e..45906987b 100644
--- a/apps/api/scripts/item-gate/export-results.ts
+++ b/apps/api/scripts/item-gate/export-results.ts
@@ -2,7 +2,14 @@ import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.j
 
 export type { FetchLike } from "./api-client.js";
 
-export type FgMonth = { month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null };
+/**
+ * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
+ * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
+ */
+export type FgMonth = {
+    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
+    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
+};
 export type FgResultRow = { sku: string; monthly: FgMonth[] };
 export type RmMonth = { month: number; year: number; effective_need: number };
 /**
@@ -33,7 +40,10 @@ export type ResultExport = {
     fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
     /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
     fg_others?: FgResultRow[];
+    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
+    settings?: ForecastSettingsFacts;
 };
+export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };
 
 /** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
 export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";
@@ -55,7 +65,7 @@ type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "fa
 type Page<T> = { items: T[]; total: number };
 
 // Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
-type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<Record<keyof FgMonth, number | null>>> };
+type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
 type RawRmRow = {
     sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
     total_need_horizon_effective?: number;
@@ -109,10 +119,28 @@ function toFgResult(row: RawFgRow): FgResultRow {
         monthly: (row.monthly_data ?? []).map((entry) => ({
             month: entry.month as number, year: entry.year as number,
             base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
+            ...m1ReadInputs(entry),
         })),
     };
 }
 
+/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
+function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
+    return {
+        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
+        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
+        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
+        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
+    };
+}
+
+/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
+function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
+    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
+    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
+    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
+}
+
 /** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
 async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
     const rows: T[] = [];
@@ -158,11 +186,13 @@ export async function exportResults(client: GateApiClient, options: ResultOption
     const fgRows = await readAllPages<RawFgRow>(client, "/forecast", period, take, maxPages);
     const othersRows = await readAllPages<RawFgRow>(client, "/forecast", { ...period, is_others: "true" }, take, maxPages);
     const rmRows = await readAllPages<RawRmRow>(client, "/forecast/rm", period, take, maxPages);
+    const settings = settingsFacts(await client.get<Partial<Record<keyof ForecastSettingsFacts, unknown>>>("/forecast/settings"));
 
     return {
         fg_run: "completed", rm_run: rmRun,
         fg: bySku(fgRows.map(toFgResult)),
         fg_others: bySku(othersRows.map(toFgResult)),
+        ...(settings ? { settings } : {}),
         rm: bySku(rmRows.map((row) => ({
             sku: skuOf(row),
             ...(typeof row.rm_slug === "string" && row.rm_slug !== "" ? { rm_slug: row.rm_slug } : {}),
diff --git a/apps/api/scripts/item-gate/intended-relations.ts b/apps/api/scripts/item-gate/intended-relations.ts
index 6c604b536..288b94f4e 100644
--- a/apps/api/scripts/item-gate/intended-relations.ts
+++ b/apps/api/scripts/item-gate/intended-relations.ts
@@ -1,7 +1,7 @@
 import { allocateStock } from "../../src/lib/planning/forecast.stock-allocation.utils.js";
 import { normalizeValue, type Gap } from "./compare.js";
 import type { DataRow } from "./export-data.js";
-import type { FgResultRow, RmResultRow } from "./export-results.js";
+import type { FgResultRow, ForecastSettingsFacts, RmResultRow } from "./export-results.js";
 import type { GateExport } from "./index.js";
 import { renameSku, type SkuMapping } from "./mapping.js";
 
@@ -18,16 +18,22 @@ import { renameSku, type SkuMapping } from "./mapping.js";
 export const RELATIONS = [
     "whole_unit_floor", "own_gross_paired_fg", "allocation_with_paired_stock", "follows_paired_allocation", "anchor_member_recommendation", "need_from_issuance",
     "anchor_member_own_issuance", "anchor_member_line_unit", "anchor_need_from_member_stock", "anchor_recommendation_from_member_stock",
+    // T24 (plan S12c-2 N14): P, R, S, and ID3 of the production clones.
+    "flagged_item_component", "paired_own_stock_recommendation", "own_issuance_safety", "category_case_merge",
 ] as const;
 export type Relation = (typeof RELATIONS)[number];
 
 /** A result value has two decimals: the allocation relations accept a difference below one hundredth plus float noise. */
 const TOLERANCE = 0.011;
 
-type FgMonthFacts = { gross: number | null; final: number | null };
+/** T24: `base` and the M1 read inputs (`model`, `actionable`, `ratio`, `addRatio`) are absent in an export made before T24. */
+type FgMonthFacts = {
+    gross: number | null; final: number | null; base?: number | null;
+    model?: string | null; actionable?: boolean | null; ratio?: number | null; addRatio?: number | null;
+};
 type FgFacts = ReadonlyMap<string, FgMonthFacts>;
 /** `horizon`: the months that the total sums (`total_need_horizon_effective`); absent in an old export, then the total sums every month of the row. */
-type RmFacts = { months: number; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
+type RmFacts = { months: number; firstPeriod?: string; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
 /** A member of an anchor group by its side B SKU (T8g): its anchor SKU, its pieces per sheet, and the KG per sheet of the group. */
 type AnchorFact = { anchor: string; yield: number; kg: number };
 /** BR8: the member stock and open PO cover the months before this horizon first, then the member safety, then the later months (A; the group horizon of the dev clones). */
@@ -65,17 +71,35 @@ export type RelationFacts = {
      */
     openPoA?: ReadonlyMap<string, number>;
     openPoB?: ReadonlyMap<string, number>;
+    /** T24: side B GOOD stock per item SKU (every exported location: the live item stock of the BOM and the RM planning). */
+    stockB: ReadonlyMap<string, number>;
+    /** T24: side A FG SKUs with `count_fg_stock_in_rm_planning` on (ID1); rule R leaves them to ID1. */
+    countFgStock: ReadonlySet<string>;
+    /** T24: side A FG status and the Others flag of each side, per SKU. */
+    statusA: ReadonlyMap<string, string>;
+    othersA: ReadonlyMap<string, boolean>;
+    othersB: ReadonlyMap<string, boolean>;
+    /** T24: the forecast settings of each build after its runs. Absent in an export made before T24: the M1 read and rule S then refuse. */
+    settingsA?: ForecastSettingsFacts;
+    settingsB?: ForecastSettingsFacts;
 };
 
 const periodOf = (year: number, month: number): string => `${year}-${String(month).padStart(2, "0")}`;
 

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
type RmFacts = { months: number; firstPeriod?: string; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    return {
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
    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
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

codex
Slice mein allocation aur M1 input ke saath sambandhit hisse mil gaye hain. Ab main baaki relation logic aur intended gap handling dekh raha hoon, jahan false removal ka risk ho sakta hai.
exec
/bin/zsh -lc "sed -n '301,450p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    const coverA = (stock: number): number => Math.max(0, totalA + rowA.safety! - stock - (facts.openPoA?.get(gap.sku) ?? 0));
    const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
    // ID4 (rm-items): side A covers the need with its QC stock ("Di QC") apart from its stock; side B counts the QC stock in its one live GOOD total.
    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
    const aObeys = equals(gap.a, coverA(rowA.stock)) || (rowB.stock > rowA.stock && equals(gap.a, coverA(rowB.stock)));
    return aObeys && equals(gap.b, recommendationB);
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

/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO). Null when a field is missing. */
function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0));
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
    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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

exec
/bin/zsh -lc "sed -n '451,610p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.js";

export type { FetchLike } from "./api-client.js";

/**
 * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
 * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
 */
export type FgMonth = {
    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
};
export type FgResultRow = { sku: string; monthly: FgMonth[] };
export type RmMonth = { month: number; year: number; effective_need: number };
/**
 * `rm_slug` is the slug of the side A API row. Side A resolves it to the RM id (`src_type` RM, `src_id`), so an RM without
 * a barcode joins its `id:<uuid>` mapping row. The compare step never compares these three fields.
 */
export type RmResultRow = {
    sku: string; total_need: number | null; recommendation_quantity: number | null; monthly: RmMonth[];
    rm_slug?: string; src_type?: "RM"; src_id?: string | null;
    /**
     * Inputs of the value relations of the slice rules (T8), read from the same API row. `safety_stock`: planning safety stock;
     * `stock`: the paired FG stock of an anchor member (side A) or the current stock; `anchor_base` and `anchor_yield`: the
     * member Base before the whole-sheet rounding and the pieces per sheet (side A, anchor group members only).
     */
    safety_stock?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    /**
     * Q32: `anchor_stock` is the own stock of the row (`current_stock`: the KA stock, 250 in the dev analysis) and `paired_fg_stock`
     * is the stock of the paired FGs in sheets (3,772.43 there). `stock` keeps its meaning for the relations (the paired FG stock when it exists).
     */
    anchor_stock?: number; paired_fg_stock?: number;
    /** `total_need_horizon_effective` of the API row: the first months of the monthly list that `total_need` sums. Absent in an export made before T9 rerun 6. */
    total_horizon?: number;
};
/** `skipped_fg_forecast_mode`: the build refused the RM run because FG Forecast mode is active (code RM_RUN_FG_FORECAST_ACTIVE). */
export type RunState = "completed" | "skipped_fg_forecast_mode";
/** The run states are absent from an export made before Q1. */
export type ResultExport = {
    fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
    /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
    fg_others?: FgResultRow[];
    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
    settings?: ForecastSettingsFacts;
};
export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };

/** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";

export type ResultOptions = {
    startMonth: number;
    startYear: number;
    horizon: number;
    take?: number;
    /** Wait between two polls, in milliseconds. */
    pollMs?: number;
    maxPolls?: number;
    /** Page cap of each list read (default 1000 pages, 200,000 rows at the default take). */
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
};

type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "failed"; error?: string };
type Page<T> = { items: T[]; total: number };

// Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
type RawRmRow = {
    sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
    total_need_horizon_effective?: number;
    planning?: {
        total_need?: number; recommendation_quantity?: number; safety_stock?: number; monthly?: Array<{ month: number; year: number; effective_need: number }>;
        anchor?: { paired_fg_stock?: number | null; yield_per_anchor_unit?: number | null; base_recommendation_quantity?: number | null } | null;
    };
};

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** The optional fields of an RM row that the slice rules read. A field the API row lacks is left out, never read as 0. */
function relationInputs(row: RawRmRow): Pick<RmResultRow, "safety_stock" | "stock" | "anchor_base" | "anchor_yield" | "anchor_stock" | "paired_fg_stock" | "total_horizon"> {
    const anchor = row.planning?.anchor;
    const stock = finite(anchor?.paired_fg_stock) ? anchor.paired_fg_stock : row.current_stock;
    return {
        ...(finite(row.planning?.safety_stock) ? { safety_stock: row.planning.safety_stock } : {}),
        ...(finite(stock) ? { stock } : {}),
        ...(finite(row.current_stock) ? { anchor_stock: row.current_stock } : {}),
        ...(finite(row.total_need_horizon_effective) ? { total_horizon: row.total_need_horizon_effective } : {}),
        ...(finite(anchor?.paired_fg_stock) ? { paired_fg_stock: anchor.paired_fg_stock } : {}),
        ...(finite(anchor?.base_recommendation_quantity) ? { anchor_base: anchor.base_recommendation_quantity } : {}),
        ...(finite(anchor?.yield_per_anchor_unit) ? { anchor_yield: anchor.yield_per_anchor_unit } : {}),
    };
}

const DEFAULT_TAKE = 200;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_MAX_POLLS = 900;
const DEFAULT_MAX_PAGES = 1_000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts one run through the build's API and waits for its status. Throws on `failed` or when the poll limit ends. */
async function runAndWait(client: GateApiClient, label: "FG" | "RM", runPath: string, body: unknown, options: ResultOptions): Promise<void> {
    const sleep = options.sleep ?? defaultSleep;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const started = await client.post<RunStatus>(runPath, body);
    for (let poll = 0; poll < maxPolls; poll += 1) {
        const status = await client.get<RunStatus>(`${runPath}/${encodeURIComponent(started.jobId)}`);
        if (status.state === "completed") return;
        if (status.state === "failed") throw new Error(`Run ${label} gagal: ${status.error ?? "tanpa pesan"}`);
        await sleep(options.pollMs ?? DEFAULT_POLL_MS);
    }
    throw new Error(`Run ${label} tidak selesai setelah ${maxPolls} kali cek`);
}

function toFgResult(row: RawFgRow): FgResultRow {
    return {
        sku: skuOf(row),
        monthly: (row.monthly_data ?? []).map((entry) => ({
            month: entry.month as number, year: entry.year as number,
            base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
            ...m1ReadInputs(entry),
        })),
    };
}

/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
    return {
        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
    };
}

/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
}

/** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await client.get<Page<T>>(path, { ...query, page, take });
        rows.push(...result.items);
        if (result.items.length === 0 || rows.length >= result.total) return rows;

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc 'rg -n "function obeysRelation|relation|settings|stockB" apps/api/scripts/item-gate/intended-relations.ts apps/api/scripts/item-gate/intended.ts' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
apps/api/scripts/item-gate/intended.ts:7:import { RELATIONS, buildRelationFacts, obeysRelation, type RelationFacts } from "./intended-relations.js";
apps/api/scripts/item-gate/intended.ts:45:     * Only a difference whose side A and side B values obey the named value relation (T8, N2; `intended-relations.ts`).
apps/api/scripts/item-gate/intended.ts:46:     * A rule that changes a number names its relation, so another difference of the same SKU stays a GAP.
apps/api/scripts/item-gate/intended.ts:48:    relation: z.enum(RELATIONS).optional(),
apps/api/scripts/item-gate/intended.ts:130:    /** The facts of the value relations (T8): forecasts, stock, recipe lines, and planning inputs of both exports. */
apps/api/scripts/item-gate/intended.ts:131:    relations?: RelationFacts;
apps/api/scripts/item-gate/intended.ts:141:        relations: buildRelationFacts(a, b, skuMapping, pairedFgSkus),
apps/api/scripts/item-gate/intended.ts:228:    if (rule.relation !== undefined && !obeysRelation(rule.relation, gap, context.relations)) return false;
apps/api/scripts/item-gate/intended-relations.ts:9: * Value relations of the slice rules (T8, plan note N2). Each relation names the exact link between the side A and the
apps/api/scripts/item-gate/intended-relations.ts:10: * side B value of one class of differences. A GAP leaves the report only when its values obey the relation, so a
apps/api/scripts/item-gate/intended-relations.ts:15: * X5 and Y2 are fixed in code (T8b, T8c) and need no relation. Q32: a KT anchor member in RM Issuance mode has need 0 (own issuance 0).
apps/api/scripts/item-gate/intended-relations.ts:26:/** A result value has two decimals: the allocation relations accept a difference below one hundredth plus float noise. */
apps/api/scripts/item-gate/intended-relations.ts:65:     * member with an open PO has no exact cover, and the KA relations refuse it.
apps/api/scripts/item-gate/intended-relations.ts:70:     * member with an open PO line has no exact cover and the KA relations refuse it.
apps/api/scripts/item-gate/intended-relations.ts:75:    stockB: ReadonlyMap<string, number>;
apps/api/scripts/item-gate/intended-relations.ts:82:    /** T24: the forecast settings of each build after its runs. Absent in an export made before T24: the M1 read and rule S then refuse. */
apps/api/scripts/item-gate/intended-relations.ts:83:    settingsA?: ForecastSettingsFacts;
apps/api/scripts/item-gate/intended-relations.ts:84:    settingsB?: ForecastSettingsFacts;
apps/api/scripts/item-gate/intended-relations.ts:120:/** Facts of the value relations. `pairedFgSkus` holds side B SKUs (the mapping is applied). */
apps/api/scripts/item-gate/intended-relations.ts:167:    const stockB = new Map<string, number>();
apps/api/scripts/item-gate/intended-relations.ts:169:        if (row.condition === "GOOD") stockB.set(text(row, "sku"), (stockB.get(text(row, "sku")) ?? 0) + Number(row.qty));
apps/api/scripts/item-gate/intended-relations.ts:189:        stockB, countFgStock: new Set((a.count_fg_stock_skus ?? []).map(renameFg)), statusA, othersA, othersB,
apps/api/scripts/item-gate/intended-relations.ts:190:        ...(a.results.settings ? { settingsA: a.results.settings } : {}),
apps/api/scripts/item-gate/intended-relations.ts:191:        ...(b.results.settings ? { settingsB: b.results.settings } : {}),
apps/api/scripts/item-gate/intended-relations.ts:202:/** The part of a BOM need or recommendation GAP that the relations read: which field, which month. */
apps/api/scripts/item-gate/intended-relations.ts:213:type BomSide = { fg: ReadonlyMap<string, FgFacts>; stock: ReadonlyMap<string, number>; others: ReadonlyMap<string, boolean>; settings?: ForecastSettingsFacts };
apps/api/scripts/item-gate/intended-relations.ts:214:const sideA = (facts: RelationFacts): BomSide => ({ fg: facts.fgA, stock: facts.stockA, others: facts.othersA, ...(facts.settingsA ? { settings: facts.settingsA } : {}) });
apps/api/scripts/item-gate/intended-relations.ts:215:const sideB = (facts: RelationFacts): BomSide => ({ fg: facts.fgB, stock: facts.stockB, others: facts.othersB, ...(facts.settingsB ? { settings: facts.settingsB } : {}) });
apps/api/scripts/item-gate/intended-relations.ts:221:    return side.settings?.fg_forecast_active === true && period === first && entry?.model !== undefined && entry.model !== null
apps/api/scripts/item-gate/intended-relations.ts:260:    const { final } = allocateStock(gross, (facts.stockB.get(sku) ?? 0) + (facts.openPoB.get(sku) ?? 0), []);
apps/api/scripts/item-gate/intended-relations.ts:313:            // A forecast that differs between the sides is not the unflooring of the lines: the other relations (X2, X4) or a GAP own it.
apps/api/scripts/item-gate/intended-relations.ts:346:    // An open PO line without an exported outstanding quantity has no exact supply: the relation refuses it.
apps/api/scripts/item-gate/intended-relations.ts:352:    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
apps/api/scripts/item-gate/intended-relations.ts:404: * planning month / W (W = the safety window of the side B settings). Totals and stock are equal; each recommendation is recommendationOf of its side.
apps/api/scripts/item-gate/intended-relations.ts:412:    const window = facts.settingsB?.safety_window_months;
apps/api/scripts/item-gate/intended-relations.ts:651: * the totals of both sides follow from the member stock, so a total that no relation explains keeps its recommendation GAP, too.
apps/api/scripts/item-gate/intended-relations.ts:684:/** A GAP obeys a relation only with facts; without them (no context) it never does. */
apps/api/scripts/item-gate/intended-relations.ts:685:export function obeysRelation(relation: Relation, gap: Gap, facts: RelationFacts | undefined): boolean {
apps/api/scripts/item-gate/intended-relations.ts:686:    return facts !== undefined && CHECKS[relation](gap, facts);

exec
/bin/zsh -lc "sed -n '610,710p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

codex
Verdict: REVISE
Summary: [Certain] P, R, and S include checks that can treat missing export data as zero, allowing a GAP to be removed without proving the documented relation. The slice contains no tests, so I could not confirm coverage for these cases.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/scripts/item-gate/intended-relations.ts:230
  evidence: `bomInput` requires `base` when the row is actionable and has `ratio`, but treats missing `addRatio` as `0`. The export comment says absent fields stay out, and the reconstructed M1 input can therefore be wrong when `add_ss_ratio` is missing.
  fix: Return `null` when an actionable M1 row needs a ratio and `addRatio` is missing; add a kept-GAP case for that missing input.
- id: F2
  severity: medium
  rule: -
  path: apps/api/scripts/item-gate/intended-relations.ts:259-260
  evidence: `flaggedNet` defaults missing side B stock and open-PO quantities to `0`. A missing stock export or a missing SKU entry in an otherwise present open-PO export can produce a reconstructed allocation and remove a GAP without establishing the available supply.
  fix: Require an explicit stock fact and an explicit open-PO quantity for the SKU before applying P; add kept-GAP cases for missing facts.

Coverage: Read the full provided diff slice; reviewed `intended-relations.ts` through line 710 and `export-results.ts` through line 150, plus `intended.ts` through line 150. The slice contains no test changes.
Limitations: Did not inspect other diff slices or run tests, as requested.
```

## Slice 2

```text
Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [what you checked]
Limitations: [what you could not check]

codex
Saya akan meninjau secara read-only. Saya memakai skill `backend-code-review` dan akan membaca slice penuh sebelum memeriksa implementasi serta aturan yang relevan.
exec
/bin/zsh -lc 'bun run team:whoami' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 exited 1 in 0ms:
$ bun scripts/check-positions.ts --whoami
origin/staging tidak terjangkau — Mode: team tidak bisa dicek; hanya membaca sampai git fetch berhasil
error: script "team:whoami" exited with code 1

exec
/bin/zsh -lc 'cat .agents/skills/backend-code-review/SKILL.md' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
---
name: backend-code-review
description: Review backend TypeScript (apps/api, and the wire contract in packages/shared) against the project rule catalog (A/E/D/H/S/J/T/G/C rule IDs, with the R/L/D1/B1/C1/N/S1/Q/BSEC checker codes) and report findings by severity with file:line and concrete fixes. Use when the user asks to review, analyze, audit, or improve backend code — pending changes, a branch, a pasted snippet, or specific files — and as the final review gate of a backend feature. Do not use for frontend (apps/web) code.
---

# Backend Code Review (Gate)

Gate position, reviewer, modes, severity, and report rules:
`references/gate-protocol.md`. Use this skill for backend (`apps/api`, `packages/shared`) code only.

## Procedure

1. Read `../backend-dev-flow/references/rules.md` (the index and the checker-code map). Open a
   detail file in `../backend-dev-flow/references/rules/` only for rules you need to confirm.
2. Confirm the earlier gates actually ran. Flag as 🔴 if visibly skipped:
   - `backend-security-review` for route, SQL, upload, import, or job changes (and its evidence file);
   - `backend-auth` checklist B: every route gated explicitly, no inherited auth (S01 exceptions);
   - tests for each changed service function and endpoint (T01, T02);
   - race, idempotency, and abuse-case tests where they apply (T07, T08, T11).
3. Check the diff against the high-miss table below, then against the rest of the catalog.
   Also check reuse and readability (`AGENTS.md` → Coding guidelines, "Reuse before you write"
   and "Readable code"): new code that duplicates a primitive in `apps/api/src/lib/`,
   `apps/api/src/middleware/`, or `packages/shared/src/lib/`, or another module; feature code
   moved into `src/lib/` (A08); names that do not match the domain terms in
   `docs/product-context.md`. Search for an existing version with CodeGraph or Grep
   (`docs/conventions/discovery.md` §1, §4).
4. Run the tool checks that are cheap and decisive. A read-only reviewer reads the author's output
   instead (`references/gate-protocol.md`).
   ```bash
   bun run --cwd apps/api check:conventions        # R001–R013 (G01, S02, D03, H05, H01, A01, E03, G02, H02, D04, D03/A05, G06, D07)
   bun run --cwd apps/api check:arch               # L1–L3, D1, B1, C1, C2, N1, N2, N2b, S1, Q1–Q4 (A01–A08, J07)
   bun run --cwd apps/api typecheck                # G13
   # Scans the whole package: skip in Snippet mode; in Pending-change mode keep only hits in changed files.
   ```
   Read the security evidence in the review spec (L158).
5. Write the report in the format below. Cite the rule ID in every finding, plus the checker
   code when one fired (`D03 (conv:R003)`).

## High-miss checks

| Rule | Check | 🔴 when |
|---|---|---|
| H01 | Wire schemas only in `@erp/shared`; BE `<feature>.schema.ts` re-exports; base pairs only. Export a base schema/DTO pair for different update bounds; derive the update body inline in the route (L155). A `Request<F><Action>Schema` needs a real shape difference (`rules/api.md` → H01). The gates see a mechanical derivative, a hand-written list envelope (R014), and an inline Prisma enum copy in `@erp/shared` and a wire re-export from a BE path, so a green gate does not prove the shape difference: read the shared file for that | A local wire `z.object`; an exported schema that is only `.partial()`/`.pick()`/`.omit()`/`.required()` of another schema; an exported `Partial<…>` DTO; a per-operation schema with no shape difference; an update schema built with `.partial()` that drops a required `version`; an inline enum array that copies a Prisma enum; a paged list schema not built with `zPaginated` (R014), or a `ResponseList<F>` name |
| H02 | `validate("json", Schema)` + `getValidated`; no `z.coerce.*` | `c.req.json()` in a controller, a mutating route without `validate`, or any `z.coerce` |
| H03 | `validate("param"\|"query", …)` with `zQueryNumber`/`zQueryBool` | Raw `c.req.param()`/`c.req.query()`, or a hand-written `transform(Number)` |
| S01 | Every route registration starts with `requirePerm`/`requireAnyPerm`; S01 exceptions per `../backend-dev-flow/references/rules/security.md` → S01 | A route without it (BSEC001), a sub-route relying on the parent, or a new global lookup entry without an owner decision |
| S02 | Every POST/PUT/PATCH/DELETE handler calls `logActivity` after success | Mutating handler without it (R002), or a new R002 exemption without a reason |
| H05 | Controllers return `sendSuccess(c, data, status)` / `csvResponse` | Raw `c.json` (R004), or a wrong status (201 create, 202 job) |
| A01 | Approved suffixes; route `export default` | Missing default export (R006), a rogue file type (N1) |
| A04 | Controller thin; only the service touches Prisma; service has no `hono` | Business `if`s or Prisma in a controller (D1), `Context` in a service |
| A02 | No cross-feature service import | A service imports another top-level feature (S1) |
| G01 | No `any`, `as any`, `Record<string, any>`, bare `Function` | Any of them (R001) |
| G02/G04 | No lazy `unknown`; no `as unknown as` in modules | `Promise<unknown>` exports (R008), forced casts without a lib helper |
| D03 | Two or more writes in one `$transaction` | Sequential writes on `prisma` (R003) |
| E03 | P2002/P2025/P2003 mapped through `prisma-errors.ts`; no pre-check read | A constraint error reaches the client as 500, or a TOCTOU `findFirst` + `create` |
| E02 | Only expected Prisma codes mapped | A catch-all that turns every error into one business error |
| D04 | Tagged-template raw SQL only | `$queryRawUnsafe`, string concat, `Prisma.raw` with input (BSEC003) |
| D05 | Sort columns from an enum | `orderBy` from a free string |
| D09 | No `await` inside a loop over rows; bulk upsert per chunk | Present |
| D08 | Atomic counters | Read-modify-write of stock or counters |
| D10 | `GetPagination`, `take` max, stable tie-break | Manual `skip`, no max, or no unique last `orderBy` |
| D11 | Delete strategy per model; soft-delete reads filter `deleted_at`; a new soft-delete table meets D11 (partial index, archive, retention job) | Missing filter, missing restore or clean-trash gate; a new soft-delete table without the partial index, archive, or retention job; a retention `NOT EXISTS` list that misses an inbound FK |
| D01 | Every `migration.sql` drops only what the change intends | An unintended `DROP INDEX`/`DROP CONSTRAINT`, for example `supplier_materials_one_preferred_per_rm` or `units_name_trgm_idx` (raw-SQL indexes that `schema.prisma` does not declare) |
| D02 | Index for every new `where`/`orderBy`/FK column | Missing `@@index` |
| D06 | Prisma enums equal `@erp/shared/enums` | Parity error |
| H04 | Mapped DTOs; no credential fields | Raw Prisma row returned, or a token field in a schema (BSEC004) |
| J06 | Worker parses `job.data` | Unparsed payload (BSEC005) |
| J02/J03 | Enqueue after commit; deterministic `jobId`; idempotent processor | `queue.add` inside `$transaction`, random job ids on retries, non-idempotent writes |
| J07 | Queues in `QUEUES` with `bullConnection`; worker registered | ioredis import in a queue file (Q1–Q4), worker missing from `src/worker.ts` |
| C03/G06 | No floating promises; `void` only for best-effort mirrors | Required work fired and forgotten |
| C04 | Timeouts on outbound calls | `fetch` without a signal |
| S10 | Server computes status, prices, actor, numbers | A Request schema carries `status`, a price, `created_by`, or a document number |
| S11 | `idempotency_key` + scope + hash + unique, in the effect's transaction | Missing on a stock, money, or document POST, or stored outside the transaction |
| S12 | Positive quantities, `CHECK` constraints, `Decimal` math | Float money, no range, no constraint |
| S13 | Posted records immutable | An update or delete path on a posted record |
| S14 | Dedicated key, reason, change row; no self-decision | Generic key, no reason, or self-approval possible |
| S17 | No update/delete on history tables | Present |
| S18 | Export permission, cap before render, formula escaping, report log | Any part missing |
| S19 | Upload size, magic bytes, random key, presigned download | Any part missing |
| D12 | Conditional write with `count` check, or locked check-then-act; `expected_version` | Read status without a lock then a plain update; `count` ignored |
| D13 | Each invariant has `@unique`, partial unique, or `CHECK` | Service-only check |
| D14 | Check-then-act in one transaction with `FOR UPDATE` or an advisory lock; fixed lock order | Read and write in separate transactions, or a new lock outside the documented order |
| T01/T02 | Tests per function, and per endpoint as `../backend-dev-flow/references/rules/testing.md` → T02 lists (S01 exception cases included) | Missing |
| T04 | Real test database; `spyOn` only for external IO | Prisma mocked, or `mock.module` on a shared module |
| T07 | Race test for stock, money, status | Missing |
| T08 | Idempotency tests: replay, conflict, parallel, per actor | Missing for an S11 endpoint |
| T09 | N+1 reviewed by hand (no helper) | A list or detail change with no N+1 review noted |
| T11 | One test per Abuse cases row | A row without a test |

## General review (fallback)

When no rule matches, still check: security (injection, SSRF, command injection, hard-coded
secrets, auth gaps, IDOR), performance (N+1, missing indexes, unbounded `Promise.all`, blocking
work), quality (duplication, deep nesting, magic numbers, poor names, missing error handling,
incomplete types), and tests (behavior not covered, flaky timing, missing edge cases).

## Report format

````markdown
# Code Review — <scope> (<mode>, self-review: yes/no)

## 🔴 Critical (must fix)
### 1. <short title> (<rule ID> (<checker code>))
`path/to/file.ts:42`
Problem: <what is wrong and the concrete consequence>.
Fix:
```ts
<corrected code>
```

## 🟡 Should fix
### 1. ...

## 🟢 Nits
### 1. ...

## ✅ Good
- <specific things done well, max 3>

Gates: security review <ran / not applicable / MISSING>, tests <present / MISSING>,
conventions <clean / N errors>, arch <clean / N errors>, typecheck <clean / N errors>.
Coverage: the full report block of `../backend-dev-flow/references/rules/owasp.md`, every line
found, not found, or n/a, with what you checked or why.
````

Follow the report rules of `references/gate-protocol.md`.

exec
/bin/zsh -lc 'cat /tmp/item-s12c2/review/code-slice-1' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
 function fgFacts(rows: readonly FgResultRow[], rename: (sku: string) => string): Map<string, FgFacts> {
-    return new Map(rows.map((row) => [rename(row.sku), new Map(row.monthly.map((entry) => [periodOf(entry.year, entry.month), { gross: entry.gross_forecast, final: entry.final_forecast }]))]));
+    return new Map(rows.map((row) => [rename(row.sku), new Map(row.monthly.map((entry) => [periodOf(entry.year, entry.month), {
+        gross: entry.gross_forecast, final: entry.final_forecast, base: entry.base_forecast,
+        ...(entry.model_used !== undefined ? { model: entry.model_used } : {}),
+        ...(entry.is_actionable !== undefined ? { actionable: entry.is_actionable } : {}),
+        ...(entry.safety_stock_ratio !== undefined ? { ratio: entry.safety_stock_ratio } : {}),
+        ...(entry.add_ss_ratio !== undefined ? { addRatio: entry.add_ss_ratio } : {}),
+    }]))]));
 }
 
 function rmFacts(rows: readonly RmResultRow[], rename: (row: RmResultRow) => string): Map<string, RmFacts> {
     return new Map(rows.map((row) => [rename(row), {
         months: row.monthly.length,
+        ...(row.monthly[0] !== undefined ? { firstPeriod: periodOf(row.monthly[0].year, row.monthly[0].month) } : {}),
         total: row.total_need,
         ...(row.safety_stock !== undefined ? { safety: row.safety_stock } : {}),
         ...(row.stock !== undefined ? { stock: row.stock } : {}),
@@ -140,6 +164,18 @@ export function buildRelationFacts(a: GateExport, b: GateExport, skuMapping: Sku
         if (memberYield > 0 && kg > 0) anchorMembers.set(renameFg(member.sku), { anchor: renameSku(skuMapping, member.anchor_sku, "RM", member.anchor_src_id ?? null), yield: memberYield, kg });
     }
     const openPoSkus = new Set(a.data.open_po_lines.map((row) => renameRow(row)));
+    const stockB = new Map<string, number>();
+    for (const row of b.data.stock) {
+        if (row.condition === "GOOD") stockB.set(text(row, "sku"), (stockB.get(text(row, "sku")) ?? 0) + Number(row.qty));
+    }
+    const statusA = new Map<string, string>();
+    const othersA = new Map<string, boolean>();
+    for (const row of a.data.master) {
+        if (row.type !== "FG") continue;
+        statusA.set(renameRow(row), text(row, "status"));
+        othersA.set(renameRow(row), row.is_others === true);
+    }
+    const othersB = new Map(b.data.master.map((row) => [text(row, "sku"), row.is_others === true]));
     // Side A names an RM with no FG by its RM id (the mapping key, as the result rows do); a row without a source type (an older export) is a paired FG.
     const outstanding = (rows: GateExport["open_po_outstanding"], rename: (row: { sku: string; src_type?: "FG" | "RM"; src_id?: string | null }) => string): Map<string, number> | undefined =>
         rows === undefined ? undefined : new Map(rows.map((row) => [rename(row), Number(row.quantity)]));
@@ -150,6 +186,9 @@ export function buildRelationFacts(a: GateExport, b: GateExport, skuMapping: Sku
         fgA: fgFacts([...a.results.fg, ...(a.results.fg_others ?? [])], renameFg),
         fgB: fgFacts([...b.results.fg, ...(b.results.fg_others ?? [])], (sku) => sku),
         stockA, linesA, linesB, sizeA, sizeB, issuanceB, anchorMembers, openPoSkus,
+        stockB, countFgStock: new Set((a.count_fg_stock_skus ?? []).map(renameFg)), statusA, othersA, othersB,
+        ...(a.results.settings ? { settingsA: a.results.settings } : {}),
+        ...(b.results.settings ? { settingsB: b.results.settings } : {}),
         rmA: rmFacts(a.results.rm, (row) => renameSku(skuMapping, row.sku, "RM", row.src_id)),
         rmB: rmFacts(b.results.rm, (row) => row.sku),
     };
@@ -170,12 +209,66 @@ function slotOf(gap: Gap): Slot | null {
     return null;
 }
 
+/** The side facts that the BOM input of one FG month reads (T24). */
+type BomSide = { fg: ReadonlyMap<string, FgFacts>; stock: ReadonlyMap<string, number>; others: ReadonlyMap<string, boolean>; settings?: ForecastSettingsFacts };
+const sideA = (facts: RelationFacts): BomSide => ({ fg: facts.fgA, stock: facts.stockA, others: facts.othersA, ...(facts.settingsA ? { settings: facts.settingsA } : {}) });
+const sideB = (facts: RelationFacts): BomSide => ({ fg: facts.fgB, stock: facts.stockB, others: facts.othersB, ...(facts.settingsB ? { settings: facts.settingsB } : {}) });
+
+/** True when the build reads the MODEL M1 of this FG month (both builds: FG Forecast mode, a non-PERCENTAGE M1 row, an FG that is not Others). */
+function readsModelM1(sku: string, period: string, months: FgFacts, side: BomSide): boolean {
+    const entry = months.get(period);
+    const first = months.keys().next().value;
+    return side.settings?.fg_forecast_active === true && period === first && entry?.model !== undefined && entry.model !== null
+        && entry.model !== "PERCENTAGE" && side.others.get(sku) !== true;
+}
+
 /**
- * X1 need per month from the exported FG forecasts: side A floors each recipe line to whole units (floor(round(final A) x quantity)) and sums
- * the lines; side B keeps the decimals (round(final B) x quantity). A `use_size_calc` line multiplies by the size of its FG first (side A: before the
- * floor, recipe-bom.utils.ts convertBomAmount; side B: exact, itemBomProduct). Null when a line has no forecast, a final is null, or a size line has no size.
+ * The FG Forecast value that one month of an FG passes to its recipe lines (T24, X1 with the MODEL M1 read). Both builds replace the gross M1 by
+ * max(0, final - base x (safety ratio + additional ratio) / 100) when `readsModelM1` holds (`recipe-bom.shared.ts` resolveModelSafety; the safety part is 0
+ * for a row that is not actionable or has no safety row), then allocate against the FG stock. The exported final is after that allocation, so the
+ * read is rebuilt only for an FG with no GOOD stock; else null. Every other month passes its final. Null when a value is missing.
  */
-function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number): { periods: string[]; a: number[]; b: number[] } | null {
+function bomInput(sku: string, period: string, side: BomSide): number | null {
+    const months = side.fg.get(sku);
+    const entry = months?.get(period);
+    if (months === undefined || entry === undefined || entry.final === null) return null;
+    if (!readsModelM1(sku, period, months, side)) return entry.final;
+    if ((side.stock.get(sku) ?? 0) !== 0 || entry.actionable === undefined || entry.actionable === null) return null;
+    const hasRatio = entry.ratio !== undefined && entry.ratio !== null;
+    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
+    const part = entry.actionable && hasRatio ? Math.max(0, entry.base! * (entry.ratio! + (entry.addRatio ?? 0)) / 100) : 0;
+    return Math.max(0, entry.final - part);
+}
+
+/**
+ * P (T24, rm-items ID9, BR26a): the side B months that an FG item with "Rencanakan Pembelian" passes to its components: its gross forecast allocated
+ * against its GOOD stock plus its outstanding open PO, each month rounded (`recipe-bom.item.shared.ts` allocateBomForecast). Side B plans every paired
+ * FG of side A this way (BR6: the script sets the flag for an FG with a paired RM). Null when the open PO export is absent or a value is missing, or
+ * when the build reads a MODEL M1 (the exported final is after the stock allocation, so the read cannot be rebuilt).
+ */
+function flaggedNet(sku: string, facts: RelationFacts): Map<string, number> | null {
+    const months = facts.fgB.get(sku);
+    if (months === undefined || facts.openPoB === undefined) return null;
+    const periods = [...months.keys()];
+    if (readsModelM1(sku, periods[0]!, months, sideB(facts))) return null;
+    const gross: number[] = [];
+    for (const period of periods) {
+        const value = months.get(period)!.gross;
+        if (value === null) return null;
+        gross.push(value);
+    }
+    const { final } = allocateStock(gross, (facts.stockB.get(sku) ?? 0) + (facts.openPoB.get(sku) ?? 0), []);
+    return new Map(periods.map((period, index) => [period, Math.round(final[index]!)]));
+}
+
+/**
+ * X1 need per month from the exported FG forecasts: side A floors each recipe line to whole units (floor(round(input A) x quantity)) and sums
+ * the lines; side B keeps the decimals (round(input B) x quantity). The input is the BOM input of the month (`bomInput`: the final, or the MODEL M1 read).
+ * A `use_size_calc` line multiplies by the size of its FG first (side A: before the floor, recipe-bom.utils.ts convertBomAmount; side B: exact,
+ * itemBomProduct). Null when a line has no forecast, an input is null, or a size line has no size. With `netFlagged` (rule P), a side B line of a paired
+ * FG takes the months of `flaggedNet` instead of its input, and its input may differ from side A.
+ */
+function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number, netFlagged = false): { periods: string[]; a: number[]; b: number[] } | null {
     const linesA = facts.linesA.get(sku);
     const linesB = facts.linesB.get(sku);
     if (linesA === undefined || linesA.length === 0 || linesB === undefined) return null;
@@ -188,14 +281,15 @@ function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number): { pe
     if (periods.length === 0 || periods.length !== months) return null;
     const a = periods.map(() => 0);
     const b = periods.map(() => 0);
+    const atA = sideA(facts);
+    const atB = sideB(facts);
     for (const line of linesA) {
-        const monthsA = facts.fgA.get(line.fg);
         const multiplier = factor(line.useSize, facts.sizeA.get(line.fg));
-        if (monthsA === undefined || multiplier === null) return null;
+        if (!facts.fgA.has(line.fg) || multiplier === null) return null;
         for (const [index, period] of periods.entries()) {
-            const final = monthsA.get(period)?.final;
-            if (final === null || final === undefined) return null;
-            a[index]! += Math.floor(Math.round(final) * line.quantity * multiplier + 1e-9);
+            const input = bomInput(line.fg, period, atA);
+            if (input === null) return null;
+            a[index]! += Math.floor(Math.round(input) * line.quantity * multiplier + 1e-9);
         }
     }
     for (const line of linesB) {
@@ -204,13 +298,21 @@ function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number): { pe

exec
/bin/zsh -lc "sed -n '1,150p' /tmp/item-s12c2/review/code-slice-1" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
 function fgFacts(rows: readonly FgResultRow[], rename: (sku: string) => string): Map<string, FgFacts> {
-    return new Map(rows.map((row) => [rename(row.sku), new Map(row.monthly.map((entry) => [periodOf(entry.year, entry.month), { gross: entry.gross_forecast, final: entry.final_forecast }]))]));
+    return new Map(rows.map((row) => [rename(row.sku), new Map(row.monthly.map((entry) => [periodOf(entry.year, entry.month), {
+        gross: entry.gross_forecast, final: entry.final_forecast, base: entry.base_forecast,
+        ...(entry.model_used !== undefined ? { model: entry.model_used } : {}),
+        ...(entry.is_actionable !== undefined ? { actionable: entry.is_actionable } : {}),
+        ...(entry.safety_stock_ratio !== undefined ? { ratio: entry.safety_stock_ratio } : {}),
+        ...(entry.add_ss_ratio !== undefined ? { addRatio: entry.add_ss_ratio } : {}),
+    }]))]));
 }
 
 function rmFacts(rows: readonly RmResultRow[], rename: (row: RmResultRow) => string): Map<string, RmFacts> {
     return new Map(rows.map((row) => [rename(row), {
         months: row.monthly.length,
+        ...(row.monthly[0] !== undefined ? { firstPeriod: periodOf(row.monthly[0].year, row.monthly[0].month) } : {}),
         total: row.total_need,
         ...(row.safety_stock !== undefined ? { safety: row.safety_stock } : {}),
         ...(row.stock !== undefined ? { stock: row.stock } : {}),
@@ -140,6 +164,18 @@ export function buildRelationFacts(a: GateExport, b: GateExport, skuMapping: Sku
         if (memberYield > 0 && kg > 0) anchorMembers.set(renameFg(member.sku), { anchor: renameSku(skuMapping, member.anchor_sku, "RM", member.anchor_src_id ?? null), yield: memberYield, kg });
     }
     const openPoSkus = new Set(a.data.open_po_lines.map((row) => renameRow(row)));
+    const stockB = new Map<string, number>();
+    for (const row of b.data.stock) {
+        if (row.condition === "GOOD") stockB.set(text(row, "sku"), (stockB.get(text(row, "sku")) ?? 0) + Number(row.qty));
+    }
+    const statusA = new Map<string, string>();
+    const othersA = new Map<string, boolean>();
+    for (const row of a.data.master) {
+        if (row.type !== "FG") continue;
+        statusA.set(renameRow(row), text(row, "status"));
+        othersA.set(renameRow(row), row.is_others === true);
+    }
+    const othersB = new Map(b.data.master.map((row) => [text(row, "sku"), row.is_others === true]));
     // Side A names an RM with no FG by its RM id (the mapping key, as the result rows do); a row without a source type (an older export) is a paired FG.
     const outstanding = (rows: GateExport["open_po_outstanding"], rename: (row: { sku: string; src_type?: "FG" | "RM"; src_id?: string | null }) => string): Map<string, number> | undefined =>
         rows === undefined ? undefined : new Map(rows.map((row) => [rename(row), Number(row.quantity)]));
@@ -150,6 +186,9 @@ export function buildRelationFacts(a: GateExport, b: GateExport, skuMapping: Sku
         fgA: fgFacts([...a.results.fg, ...(a.results.fg_others ?? [])], renameFg),
         fgB: fgFacts([...b.results.fg, ...(b.results.fg_others ?? [])], (sku) => sku),
         stockA, linesA, linesB, sizeA, sizeB, issuanceB, anchorMembers, openPoSkus,
+        stockB, countFgStock: new Set((a.count_fg_stock_skus ?? []).map(renameFg)), statusA, othersA, othersB,
+        ...(a.results.settings ? { settingsA: a.results.settings } : {}),
+        ...(b.results.settings ? { settingsB: b.results.settings } : {}),
         rmA: rmFacts(a.results.rm, (row) => renameSku(skuMapping, row.sku, "RM", row.src_id)),
         rmB: rmFacts(b.results.rm, (row) => row.sku),
     };
@@ -170,12 +209,66 @@ function slotOf(gap: Gap): Slot | null {
     return null;
 }
 
+/** The side facts that the BOM input of one FG month reads (T24). */
+type BomSide = { fg: ReadonlyMap<string, FgFacts>; stock: ReadonlyMap<string, number>; others: ReadonlyMap<string, boolean>; settings?: ForecastSettingsFacts };
+const sideA = (facts: RelationFacts): BomSide => ({ fg: facts.fgA, stock: facts.stockA, others: facts.othersA, ...(facts.settingsA ? { settings: facts.settingsA } : {}) });
+const sideB = (facts: RelationFacts): BomSide => ({ fg: facts.fgB, stock: facts.stockB, others: facts.othersB, ...(facts.settingsB ? { settings: facts.settingsB } : {}) });
+
+/** True when the build reads the MODEL M1 of this FG month (both builds: FG Forecast mode, a non-PERCENTAGE M1 row, an FG that is not Others). */
+function readsModelM1(sku: string, period: string, months: FgFacts, side: BomSide): boolean {
+    const entry = months.get(period);
+    const first = months.keys().next().value;
+    return side.settings?.fg_forecast_active === true && period === first && entry?.model !== undefined && entry.model !== null
+        && entry.model !== "PERCENTAGE" && side.others.get(sku) !== true;
+}
+
 /**
- * X1 need per month from the exported FG forecasts: side A floors each recipe line to whole units (floor(round(final A) x quantity)) and sums
- * the lines; side B keeps the decimals (round(final B) x quantity). A `use_size_calc` line multiplies by the size of its FG first (side A: before the
- * floor, recipe-bom.utils.ts convertBomAmount; side B: exact, itemBomProduct). Null when a line has no forecast, a final is null, or a size line has no size.
+ * The FG Forecast value that one month of an FG passes to its recipe lines (T24, X1 with the MODEL M1 read). Both builds replace the gross M1 by
+ * max(0, final - base x (safety ratio + additional ratio) / 100) when `readsModelM1` holds (`recipe-bom.shared.ts` resolveModelSafety; the safety part is 0
+ * for a row that is not actionable or has no safety row), then allocate against the FG stock. The exported final is after that allocation, so the
+ * read is rebuilt only for an FG with no GOOD stock; else null. Every other month passes its final. Null when a value is missing.
  */
-function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number): { periods: string[]; a: number[]; b: number[] } | null {
+function bomInput(sku: string, period: string, side: BomSide): number | null {
+    const months = side.fg.get(sku);
+    const entry = months?.get(period);
+    if (months === undefined || entry === undefined || entry.final === null) return null;
+    if (!readsModelM1(sku, period, months, side)) return entry.final;
+    if ((side.stock.get(sku) ?? 0) !== 0 || entry.actionable === undefined || entry.actionable === null) return null;
+    const hasRatio = entry.ratio !== undefined && entry.ratio !== null;
+    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
+    const part = entry.actionable && hasRatio ? Math.max(0, entry.base! * (entry.ratio! + (entry.addRatio ?? 0)) / 100) : 0;
+    return Math.max(0, entry.final - part);
+}
+
+/**
+ * P (T24, rm-items ID9, BR26a): the side B months that an FG item with "Rencanakan Pembelian" passes to its components: its gross forecast allocated
+ * against its GOOD stock plus its outstanding open PO, each month rounded (`recipe-bom.item.shared.ts` allocateBomForecast). Side B plans every paired
+ * FG of side A this way (BR6: the script sets the flag for an FG with a paired RM). Null when the open PO export is absent or a value is missing, or
+ * when the build reads a MODEL M1 (the exported final is after the stock allocation, so the read cannot be rebuilt).
+ */
+function flaggedNet(sku: string, facts: RelationFacts): Map<string, number> | null {
+    const months = facts.fgB.get(sku);
+    if (months === undefined || facts.openPoB === undefined) return null;
+    const periods = [...months.keys()];
+    if (readsModelM1(sku, periods[0]!, months, sideB(facts))) return null;
+    const gross: number[] = [];
+    for (const period of periods) {
+        const value = months.get(period)!.gross;
+        if (value === null) return null;
+        gross.push(value);
+    }
+    const { final } = allocateStock(gross, (facts.stockB.get(sku) ?? 0) + (facts.openPoB.get(sku) ?? 0), []);
+    return new Map(periods.map((period, index) => [period, Math.round(final[index]!)]));
+}
+
+/**
+ * X1 need per month from the exported FG forecasts: side A floors each recipe line to whole units (floor(round(input A) x quantity)) and sums
+ * the lines; side B keeps the decimals (round(input B) x quantity). The input is the BOM input of the month (`bomInput`: the final, or the MODEL M1 read).
+ * A `use_size_calc` line multiplies by the size of its FG first (side A: before the floor, recipe-bom.utils.ts convertBomAmount; side B: exact,
+ * itemBomProduct). Null when a line has no forecast, an input is null, or a size line has no size. With `netFlagged` (rule P), a side B line of a paired
+ * FG takes the months of `flaggedNet` instead of its input, and its input may differ from side A.
+ */
+function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number, netFlagged = false): { periods: string[]; a: number[]; b: number[] } | null {
     const linesA = facts.linesA.get(sku);
     const linesB = facts.linesB.get(sku);
     if (linesA === undefined || linesA.length === 0 || linesB === undefined) return null;
@@ -188,14 +281,15 @@ function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number): { pe
     if (periods.length === 0 || periods.length !== months) return null;
     const a = periods.map(() => 0);
     const b = periods.map(() => 0);
+    const atA = sideA(facts);
+    const atB = sideB(facts);
     for (const line of linesA) {
-        const monthsA = facts.fgA.get(line.fg);
         const multiplier = factor(line.useSize, facts.sizeA.get(line.fg));
-        if (monthsA === undefined || multiplier === null) return null;
+        if (!facts.fgA.has(line.fg) || multiplier === null) return null;
         for (const [index, period] of periods.entries()) {
-            const final = monthsA.get(period)?.final;
-            if (final === null || final === undefined) return null;
-            a[index]! += Math.floor(Math.round(final) * line.quantity * multiplier + 1e-9);
+            const input = bomInput(line.fg, period, atA);
+            if (input === null) return null;
+            a[index]! += Math.floor(Math.round(input) * line.quantity * multiplier + 1e-9);
         }
     }
     for (const line of linesB) {
@@ -204,13 +298,21 @@ function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number): { pe

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
type RmFacts = { months: number; firstPeriod?: string; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    return {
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
    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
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

exec
/bin/zsh -lc "sed -n '301,460p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    const coverA = (stock: number): number => Math.max(0, totalA + rowA.safety! - stock - (facts.openPoA?.get(gap.sku) ?? 0));
    const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
    // ID4 (rm-items): side A covers the need with its QC stock ("Di QC") apart from its stock; side B counts the QC stock in its one live GOOD total.
    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
    const aObeys = equals(gap.a, coverA(rowA.stock)) || (rowB.stock > rowA.stock && equals(gap.a, coverA(rowB.stock)));
    return aObeys && equals(gap.b, recommendationB);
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

/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO). Null when a field is missing. */
function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0));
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
    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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

exec
/bin/zsh -lc "sed -n '461,610p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.js";

export type { FetchLike } from "./api-client.js";

/**
 * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
 * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
 */
export type FgMonth = {
    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
};
export type FgResultRow = { sku: string; monthly: FgMonth[] };
export type RmMonth = { month: number; year: number; effective_need: number };
/**
 * `rm_slug` is the slug of the side A API row. Side A resolves it to the RM id (`src_type` RM, `src_id`), so an RM without
 * a barcode joins its `id:<uuid>` mapping row. The compare step never compares these three fields.
 */
export type RmResultRow = {
    sku: string; total_need: number | null; recommendation_quantity: number | null; monthly: RmMonth[];
    rm_slug?: string; src_type?: "RM"; src_id?: string | null;
    /**
     * Inputs of the value relations of the slice rules (T8), read from the same API row. `safety_stock`: planning safety stock;
     * `stock`: the paired FG stock of an anchor member (side A) or the current stock; `anchor_base` and `anchor_yield`: the
     * member Base before the whole-sheet rounding and the pieces per sheet (side A, anchor group members only).
     */
    safety_stock?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    /**
     * Q32: `anchor_stock` is the own stock of the row (`current_stock`: the KA stock, 250 in the dev analysis) and `paired_fg_stock`
     * is the stock of the paired FGs in sheets (3,772.43 there). `stock` keeps its meaning for the relations (the paired FG stock when it exists).
     */
    anchor_stock?: number; paired_fg_stock?: number;
    /** `total_need_horizon_effective` of the API row: the first months of the monthly list that `total_need` sums. Absent in an export made before T9 rerun 6. */
    total_horizon?: number;
};
/** `skipped_fg_forecast_mode`: the build refused the RM run because FG Forecast mode is active (code RM_RUN_FG_FORECAST_ACTIVE). */
export type RunState = "completed" | "skipped_fg_forecast_mode";
/** The run states are absent from an export made before Q1. */
export type ResultExport = {
    fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
    /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
    fg_others?: FgResultRow[];
    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
    settings?: ForecastSettingsFacts;
};
export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };

/** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";

export type ResultOptions = {
    startMonth: number;
    startYear: number;
    horizon: number;
    take?: number;
    /** Wait between two polls, in milliseconds. */
    pollMs?: number;
    maxPolls?: number;
    /** Page cap of each list read (default 1000 pages, 200,000 rows at the default take). */
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
};

type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "failed"; error?: string };
type Page<T> = { items: T[]; total: number };

// Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
type RawRmRow = {
    sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
    total_need_horizon_effective?: number;
    planning?: {
        total_need?: number; recommendation_quantity?: number; safety_stock?: number; monthly?: Array<{ month: number; year: number; effective_need: number }>;
        anchor?: { paired_fg_stock?: number | null; yield_per_anchor_unit?: number | null; base_recommendation_quantity?: number | null } | null;
    };
};

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** The optional fields of an RM row that the slice rules read. A field the API row lacks is left out, never read as 0. */
function relationInputs(row: RawRmRow): Pick<RmResultRow, "safety_stock" | "stock" | "anchor_base" | "anchor_yield" | "anchor_stock" | "paired_fg_stock" | "total_horizon"> {
    const anchor = row.planning?.anchor;
    const stock = finite(anchor?.paired_fg_stock) ? anchor.paired_fg_stock : row.current_stock;
    return {
        ...(finite(row.planning?.safety_stock) ? { safety_stock: row.planning.safety_stock } : {}),
        ...(finite(stock) ? { stock } : {}),
        ...(finite(row.current_stock) ? { anchor_stock: row.current_stock } : {}),
        ...(finite(row.total_need_horizon_effective) ? { total_horizon: row.total_need_horizon_effective } : {}),
        ...(finite(anchor?.paired_fg_stock) ? { paired_fg_stock: anchor.paired_fg_stock } : {}),
        ...(finite(anchor?.base_recommendation_quantity) ? { anchor_base: anchor.base_recommendation_quantity } : {}),
        ...(finite(anchor?.yield_per_anchor_unit) ? { anchor_yield: anchor.yield_per_anchor_unit } : {}),
    };
}

const DEFAULT_TAKE = 200;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_MAX_POLLS = 900;
const DEFAULT_MAX_PAGES = 1_000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts one run through the build's API and waits for its status. Throws on `failed` or when the poll limit ends. */
async function runAndWait(client: GateApiClient, label: "FG" | "RM", runPath: string, body: unknown, options: ResultOptions): Promise<void> {
    const sleep = options.sleep ?? defaultSleep;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const started = await client.post<RunStatus>(runPath, body);
    for (let poll = 0; poll < maxPolls; poll += 1) {
        const status = await client.get<RunStatus>(`${runPath}/${encodeURIComponent(started.jobId)}`);
        if (status.state === "completed") return;
        if (status.state === "failed") throw new Error(`Run ${label} gagal: ${status.error ?? "tanpa pesan"}`);
        await sleep(options.pollMs ?? DEFAULT_POLL_MS);
    }
    throw new Error(`Run ${label} tidak selesai setelah ${maxPolls} kali cek`);
}

function toFgResult(row: RawFgRow): FgResultRow {
    return {
        sku: skuOf(row),
        monthly: (row.monthly_data ?? []).map((entry) => ({
            month: entry.month as number, year: entry.year as number,
            base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
            ...m1ReadInputs(entry),
        })),
    };
}

/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
    return {
        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
    };
}

/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
}

/** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await client.get<Page<T>>(path, { ...query, page, take });
        rows.push(...result.items);
        if (result.items.length === 0 || rows.length >= result.total) return rows;

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '220,275p' apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
exec
/bin/zsh -lc "sed -n '150,300p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

/** Removes each GAP that the first matching row covers. `applied` counts the GAPs per row, rows with no match included. */
export function applyIntended(
    gaps: readonly Gap[], intended: readonly IntendedDifference[], context: IntendedContext = {},
): { gaps: Gap[]; applied: AppliedDifference[] } {
    const counts = new Map<IntendedDifference, number>(intended.map((row) => [row, 0]));
    const removed = new Map<IntendedDifference, RemovedValue[]>();
    const remaining: Gap[] = [];
    for (const gap of gaps) {
        const row = intended.find((candidate) => matches(candidate.rule, gap, context));
        if (row) {
            counts.set(row, (counts.get(row) ?? 0) + 1);
            if (row.rule.list_values === true) removed.set(row, [...(removed.get(row) ?? []), { sku: gap.sku, key: gap.key, field: gap.field, a: gap.a, b: gap.b }]);
        } else remaining.push(gap);
    }
    return {
        gaps: remaining,
        applied: intended.map((row) => ({ id: row.id, area: row.area, count: counts.get(row) ?? 0, ...(removed.has(row) ? { removed: removed.get(row)! } : {}) })),
    };
}

codex
Verdict: APPROVED
Summary: Tidak ada temuan pada slice yang ditinjau. Relasi P, pembacaan MODEL M1, dan fakta ekspor yang diperiksa memakai nilai pembanding yang spesifik serta menolak data penting yang hilang.

Findings:
- None.

Coverage: Membaca penuh `code-slice-1`; memeriksa `intended-relations.ts`, `export-results.ts`, dan `intended.ts`, termasuk pembentukan fakta, aturan P/R/S/ID3, dan pencocokan intended differences. Slice ini tidak memuat tes. Tidak menjalankan tes, sesuai instruksi.

Limitations: Peninjauan ini terbatas pada bagian yang tersedia dalam slice 2 dari 6. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga mode tim tidak dapat diverifikasi.
```

## Slice 3

```text
Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [what you checked]
Limitations: [what you could not check]

codex
Saya akan membaca slice dan aturan review yang berlaku, lalu memeriksa implementasi serta bukti tes tanpa menjalankan tes atau mengubah berkas.
exec
/bin/zsh -lc 'cat .agents/skills/backend-code-review/SKILL.md' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
---
name: backend-code-review
description: Review backend TypeScript (apps/api, and the wire contract in packages/shared) against the project rule catalog (A/E/D/H/S/J/T/G/C rule IDs, with the R/L/D1/B1/C1/N/S1/Q/BSEC checker codes) and report findings by severity with file:line and concrete fixes. Use when the user asks to review, analyze, audit, or improve backend code — pending changes, a branch, a pasted snippet, or specific files — and as the final review gate of a backend feature. Do not use for frontend (apps/web) code.
---

# Backend Code Review (Gate)

Gate position, reviewer, modes, severity, and report rules:
`references/gate-protocol.md`. Use this skill for backend (`apps/api`, `packages/shared`) code only.

## Procedure

1. Read `../backend-dev-flow/references/rules.md` (the index and the checker-code map). Open a
   detail file in `../backend-dev-flow/references/rules/` only for rules you need to confirm.
2. Confirm the earlier gates actually ran. Flag as 🔴 if visibly skipped:
   - `backend-security-review` for route, SQL, upload, import, or job changes (and its evidence file);
   - `backend-auth` checklist B: every route gated explicitly, no inherited auth (S01 exceptions);
   - tests for each changed service function and endpoint (T01, T02);
   - race, idempotency, and abuse-case tests where they apply (T07, T08, T11).
3. Check the diff against the high-miss table below, then against the rest of the catalog.
   Also check reuse and readability (`AGENTS.md` → Coding guidelines, "Reuse before you write"
   and "Readable code"): new code that duplicates a primitive in `apps/api/src/lib/`,
   `apps/api/src/middleware/`, or `packages/shared/src/lib/`, or another module; feature code
   moved into `src/lib/` (A08); names that do not match the domain terms in
   `docs/product-context.md`. Search for an existing version with CodeGraph or Grep
   (`docs/conventions/discovery.md` §1, §4).
4. Run the tool checks that are cheap and decisive. A read-only reviewer reads the author's output
   instead (`references/gate-protocol.md`).
   ```bash
   bun run --cwd apps/api check:conventions        # R001–R013 (G01, S02, D03, H05, H01, A01, E03, G02, H02, D04, D03/A05, G06, D07)
   bun run --cwd apps/api check:arch               # L1–L3, D1, B1, C1, C2, N1, N2, N2b, S1, Q1–Q4 (A01–A08, J07)
   bun run --cwd apps/api typecheck                # G13
   # Scans the whole package: skip in Snippet mode; in Pending-change mode keep only hits in changed files.
   ```
   Read the security evidence in the review spec (L158).
5. Write the report in the format below. Cite the rule ID in every finding, plus the checker
   code when one fired (`D03 (conv:R003)`).

## High-miss checks

| Rule | Check | 🔴 when |
|---|---|---|
| H01 | Wire schemas only in `@erp/shared`; BE `<feature>.schema.ts` re-exports; base pairs only. Export a base schema/DTO pair for different update bounds; derive the update body inline in the route (L155). A `Request<F><Action>Schema` needs a real shape difference (`rules/api.md` → H01). The gates see a mechanical derivative, a hand-written list envelope (R014), and an inline Prisma enum copy in `@erp/shared` and a wire re-export from a BE path, so a green gate does not prove the shape difference: read the shared file for that | A local wire `z.object`; an exported schema that is only `.partial()`/`.pick()`/`.omit()`/`.required()` of another schema; an exported `Partial<…>` DTO; a per-operation schema with no shape difference; an update schema built with `.partial()` that drops a required `version`; an inline enum array that copies a Prisma enum; a paged list schema not built with `zPaginated` (R014), or a `ResponseList<F>` name |
| H02 | `validate("json", Schema)` + `getValidated`; no `z.coerce.*` | `c.req.json()` in a controller, a mutating route without `validate`, or any `z.coerce` |
| H03 | `validate("param"\|"query", …)` with `zQueryNumber`/`zQueryBool` | Raw `c.req.param()`/`c.req.query()`, or a hand-written `transform(Number)` |
| S01 | Every route registration starts with `requirePerm`/`requireAnyPerm`; S01 exceptions per `../backend-dev-flow/references/rules/security.md` → S01 | A route without it (BSEC001), a sub-route relying on the parent, or a new global lookup entry without an owner decision |
| S02 | Every POST/PUT/PATCH/DELETE handler calls `logActivity` after success | Mutating handler without it (R002), or a new R002 exemption without a reason |
| H05 | Controllers return `sendSuccess(c, data, status)` / `csvResponse` | Raw `c.json` (R004), or a wrong status (201 create, 202 job) |
| A01 | Approved suffixes; route `export default` | Missing default export (R006), a rogue file type (N1) |
| A04 | Controller thin; only the service touches Prisma; service has no `hono` | Business `if`s or Prisma in a controller (D1), `Context` in a service |
| A02 | No cross-feature service import | A service imports another top-level feature (S1) |
| G01 | No `any`, `as any`, `Record<string, any>`, bare `Function` | Any of them (R001) |
| G02/G04 | No lazy `unknown`; no `as unknown as` in modules | `Promise<unknown>` exports (R008), forced casts without a lib helper |
| D03 | Two or more writes in one `$transaction` | Sequential writes on `prisma` (R003) |
| E03 | P2002/P2025/P2003 mapped through `prisma-errors.ts`; no pre-check read | A constraint error reaches the client as 500, or a TOCTOU `findFirst` + `create` |
| E02 | Only expected Prisma codes mapped | A catch-all that turns every error into one business error |
| D04 | Tagged-template raw SQL only | `$queryRawUnsafe`, string concat, `Prisma.raw` with input (BSEC003) |
| D05 | Sort columns from an enum | `orderBy` from a free string |
| D09 | No `await` inside a loop over rows; bulk upsert per chunk | Present |
| D08 | Atomic counters | Read-modify-write of stock or counters |
| D10 | `GetPagination`, `take` max, stable tie-break | Manual `skip`, no max, or no unique last `orderBy` |
| D11 | Delete strategy per model; soft-delete reads filter `deleted_at`; a new soft-delete table meets D11 (partial index, archive, retention job) | Missing filter, missing restore or clean-trash gate; a new soft-delete table without the partial index, archive, or retention job; a retention `NOT EXISTS` list that misses an inbound FK |
| D01 | Every `migration.sql` drops only what the change intends | An unintended `DROP INDEX`/`DROP CONSTRAINT`, for example `supplier_materials_one_preferred_per_rm` or `units_name_trgm_idx` (raw-SQL indexes that `schema.prisma` does not declare) |
| D02 | Index for every new `where`/`orderBy`/FK column | Missing `@@index` |
| D06 | Prisma enums equal `@erp/shared/enums` | Parity error |
| H04 | Mapped DTOs; no credential fields | Raw Prisma row returned, or a token field in a schema (BSEC004) |
| J06 | Worker parses `job.data` | Unparsed payload (BSEC005) |
| J02/J03 | Enqueue after commit; deterministic `jobId`; idempotent processor | `queue.add` inside `$transaction`, random job ids on retries, non-idempotent writes |
| J07 | Queues in `QUEUES` with `bullConnection`; worker registered | ioredis import in a queue file (Q1–Q4), worker missing from `src/worker.ts` |
| C03/G06 | No floating promises; `void` only for best-effort mirrors | Required work fired and forgotten |
| C04 | Timeouts on outbound calls | `fetch` without a signal |
| S10 | Server computes status, prices, actor, numbers | A Request schema carries `status`, a price, `created_by`, or a document number |
| S11 | `idempotency_key` + scope + hash + unique, in the effect's transaction | Missing on a stock, money, or document POST, or stored outside the transaction |
| S12 | Positive quantities, `CHECK` constraints, `Decimal` math | Float money, no range, no constraint |
| S13 | Posted records immutable | An update or delete path on a posted record |
| S14 | Dedicated key, reason, change row; no self-decision | Generic key, no reason, or self-approval possible |
| S17 | No update/delete on history tables | Present |
| S18 | Export permission, cap before render, formula escaping, report log | Any part missing |
| S19 | Upload size, magic bytes, random key, presigned download | Any part missing |
| D12 | Conditional write with `count` check, or locked check-then-act; `expected_version` | Read status without a lock then a plain update; `count` ignored |
| D13 | Each invariant has `@unique`, partial unique, or `CHECK` | Service-only check |
| D14 | Check-then-act in one transaction with `FOR UPDATE` or an advisory lock; fixed lock order | Read and write in separate transactions, or a new lock outside the documented order |
| T01/T02 | Tests per function, and per endpoint as `../backend-dev-flow/references/rules/testing.md` → T02 lists (S01 exception cases included) | Missing |
| T04 | Real test database; `spyOn` only for external IO | Prisma mocked, or `mock.module` on a shared module |
| T07 | Race test for stock, money, status | Missing |
| T08 | Idempotency tests: replay, conflict, parallel, per actor | Missing for an S11 endpoint |
| T09 | N+1 reviewed by hand (no helper) | A list or detail change with no N+1 review noted |
| T11 | One test per Abuse cases row | A row without a test |

## General review (fallback)

When no rule matches, still check: security (injection, SSRF, command injection, hard-coded
secrets, auth gaps, IDOR), performance (N+1, missing indexes, unbounded `Promise.all`, blocking
work), quality (duplication, deep nesting, magic numbers, poor names, missing error handling,
incomplete types), and tests (behavior not covered, flaky timing, missing edge cases).

## Report format

````markdown
# Code Review — <scope> (<mode>, self-review: yes/no)

## 🔴 Critical (must fix)
### 1. <short title> (<rule ID> (<checker code>))
`path/to/file.ts:42`
Problem: <what is wrong and the concrete consequence>.
Fix:
```ts
<corrected code>
```

## 🟡 Should fix
### 1. ...

## 🟢 Nits
### 1. ...

## ✅ Good
- <specific things done well, max 3>

Gates: security review <ran / not applicable / MISSING>, tests <present / MISSING>,
conventions <clean / N errors>, arch <clean / N errors>, typecheck <clean / N errors>.
Coverage: the full report block of `../backend-dev-flow/references/rules/owasp.md`, every line
found, not found, or n/a, with what you checked or why.
````

Follow the report rules of `references/gate-protocol.md`.

exec
/bin/zsh -lc 'cat /tmp/item-s12c2/review/code-slice-2' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
         if (monthsB === undefined && !facts.fgA.has(line.recipe)) continue;
         const multiplier = factor(line.useSize, facts.sizeB.get(line.recipe));
         if (monthsB === undefined || multiplier === null) return null;
+        const net = netFlagged && facts.pairedFg.has(line.recipe) ? flaggedNet(line.recipe, facts) : undefined;
+        if (net === null) return null;
         for (const [index, period] of periods.entries()) {
-            const final = monthsB.get(period)?.final;
-            const finalA = facts.fgA.get(line.recipe)?.get(period)?.final;
-            if (final === null || final === undefined || finalA === null || finalA === undefined) return null;
+            if (net !== undefined) {
+                const value = net.get(period);
+                if (value === undefined) return null;
+                b[index]! += value * line.quantity * multiplier;
+                continue;
+            }
+            const input = bomInput(line.recipe, period, atB);
+            const inputA = facts.fgA.has(line.recipe) ? bomInput(line.recipe, period, atA) : null;
+            if (input === null || inputA === null) return null;
             // A forecast that differs between the sides is not the unflooring of the lines: the other relations (X2, X4) or a GAP own it.
-            if (Math.round(finalA) !== Math.round(final)) return null;
-            b[index]! += Math.round(final) * line.quantity * multiplier;
+            if (Math.round(inputA) !== Math.round(input)) return null;
+            b[index]! += Math.round(input) * line.quantity * multiplier;
         }
     }
     return { periods, a, b };
@@ -219,14 +321,14 @@ function wholeUnitNeeds(sku: string, facts: RelationFacts, months: number): { pe
 /**
  * X1: both values of the GAP equal the rebuilt values (compare step rounding). Need per month and the total follow wholeUnitNeeds; the recommendation is
  * max(0, total + safety - stock - open PO) on each side from the exported fields, with the total rebuilt and equal to the exported total of the row.
- * A difference that the unflooring of the lines does not give stays a GAP, however small.
+ * A difference that the unflooring of the lines does not give stays a GAP, however small. With `netFlagged` it is rule P (T24).
  */
-function wholeUnitFloor(gap: Gap, facts: RelationFacts): boolean {
+function wholeUnitRelation(gap: Gap, facts: RelationFacts, netFlagged: boolean): boolean {
     const slot = slotOf(gap);
     const rowA = facts.rmA.get(gap.sku);
     const rowB = facts.rmB.get(gap.sku);
     if (slot === null || rowA === undefined || rowB === undefined || rowA.months !== rowB.months) return false;
-    const needs = wholeUnitNeeds(gap.sku, facts, rowA.months);
+    const needs = wholeUnitNeeds(gap.sku, facts, rowA.months, netFlagged);
     if (needs === null) return false;
     // The total sums the first `horizon` months of the row (the item's total need horizon), never a fixed count; both sides must hold the same horizon.
     const horizon = rowA.horizon ?? rowA.months;
@@ -244,9 +346,88 @@ function wholeUnitFloor(gap: Gap, facts: RelationFacts): boolean {
     // An open PO line without an exported outstanding quantity has no exact supply: the relation refuses it.
     const exact = facts.openPoA !== undefined && facts.openPoB !== undefined;
     if (!exact && facts.openPoSkus.has(gap.sku)) return false;
-    const recommendationA = Math.max(0, totalA + rowA.safety - rowA.stock - (facts.openPoA?.get(gap.sku) ?? 0));
+    const coverA = (stock: number): number => Math.max(0, totalA + rowA.safety! - stock - (facts.openPoA?.get(gap.sku) ?? 0));
     const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
-    return equals(gap.a, recommendationA) && equals(gap.b, recommendationB);
+    // ID4 (rm-items): side A covers the need with its QC stock ("Di QC") apart from its stock; side B counts the QC stock in its one live GOOD total.
+    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
+    const aObeys = equals(gap.a, coverA(rowA.stock)) || (rowB.stock > rowA.stock && equals(gap.a, coverA(rowB.stock)));
+    return aObeys && equals(gap.b, recommendationB);
+}
+
+const wholeUnitFloor = (gap: Gap, facts: RelationFacts): boolean => wholeUnitRelation(gap, facts, false);
+
+/** P (T24): a component with at least one recipe line of an FG item with "Rencanakan Pembelian" follows the netting of that item (`flaggedNet`). */
+function flaggedItemComponent(gap: Gap, facts: RelationFacts): boolean {
+    const lines = facts.linesB.get(gap.sku);
+    if (lines === undefined || !lines.some((line) => facts.pairedFg.has(line.recipe))) return false;
+    return wholeUnitRelation(gap, facts, true);
+}
+
+/** X3 on the totals (rm-items ID5): A total = sum of round(final A), B total = sum of max(0, round(gross A)) over the horizon of the row. */
+function ownGrossTotals(sku: string, a: RmFacts, b: RmFacts, facts: RelationFacts): boolean {
+    const months = facts.fgA.get(sku);
+    const horizon = a.horizon ?? a.months;
+    if (months === undefined || a.total === null || b.total === null || horizon !== (b.horizon ?? b.months)) return false;
+    const entries = [...months.values()].slice(0, horizon);
+    if (entries.length !== horizon || entries.some((entry) => entry.final === null || entry.gross === null)) return false;
+    const totalA = entries.reduce((sum, entry) => sum + Math.round(entry.final!), 0);
+    const totalB = entries.reduce((sum, entry) => sum + Math.max(0, Math.round(entry.gross!)), 0);
+    return equals(normalizeValue(a.total), totalA) && equals(normalizeValue(b.total), totalB);
+}
+
+/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO). Null when a field is missing. */
+function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
+    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
+    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0));
+}
+
+/**
+ * R (T24, rm-items ID5): a paired FG without `count_fg_stock_in_rm_planning` is planned itself on side B and counts its own item stock; side A planned
+ * the paired RM with its own stock. Totals and safety are equal; the stock differs; each recommendation is recommendationOf of its side.
+ */
+function pairedOwnStockRecommendation(gap: Gap, facts: RelationFacts): boolean {
+    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
+    if (!facts.pairedFg.has(gap.sku) || facts.countFgStock.has(gap.sku)) return false;
+    const a = facts.rmA.get(gap.sku);
+    const b = facts.rmB.get(gap.sku);
+    if (a === undefined || b === undefined || a.total === null || b.total === null || a.safety === undefined || b.safety === undefined) return false;
+    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
+    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
+    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
+    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
+    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
+}
+
+/**
+ * S (T24, rm-items ID10, BR24): a paired FG whose side A status is neither ACTIVE nor FAVOURITE. Side A skipped its FG issuance (the self line of an
+ * FG outside the BOM statuses); side B counts the item's own issuance. B safety - A safety = the side B issuance of the W months before the first
+ * planning month / W (W = the safety window of the side B settings). Totals and stock are equal; each recommendation is recommendationOf of its side.
+ */
+function ownIssuanceSafety(gap: Gap, facts: RelationFacts): boolean {
+    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
+    const status = facts.statusA.get(gap.sku);
+    if (!facts.pairedFg.has(gap.sku) || status === undefined || status === "ACTIVE" || status === "FAVOURITE" || facts.othersB.get(gap.sku) === true) return false;
+    const a = facts.rmA.get(gap.sku);
+    const b = facts.rmB.get(gap.sku);
+    const window = facts.settingsB?.safety_window_months;
+    if (a === undefined || b === undefined || window === undefined || b.firstPeriod === undefined || a.safety === undefined || b.safety === undefined) return false;
+    if (a.total === null || b.total === null || normalizeValue(a.total) !== normalizeValue(b.total) || a.stock !== b.stock) return false;
+    const [year, month] = b.firstPeriod.split("-").map(Number) as [number, number];
+    let issued = 0;
+    for (let back = 1; back <= window; back += 1) {
+        const index = year * 12 + (month - 1) - back;
+        issued += facts.issuanceB.get(gap.sku)?.get(periodOf(Math.floor(index / 12), (index % 12) + 1)) ?? 0;
+    }
+    if (!close(b.safety - a.safety, issued / window)) return false;
+    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
+    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
+    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
+}
+
+/** ID3 (T24, data.md ID3, BR5): one item category per name, compared case-insensitive after trim; the side B name is one of the merged spellings. */
+function categoryCaseMerge(gap: Gap): boolean {
+    if (gap.group !== "master" || gap.field !== "category" || gap.kind !== "changed" || gap.a === null || gap.b === null) return false;
+    return gap.a !== gap.b && gap.a.trim().toLowerCase() === gap.b.trim().toLowerCase();
 }
 
 /** X3: a paired FG item is planned itself. Need A = round(final A); need B = max(0, round(gross A)); total = the sum over the months. */
@@ -488,6 +669,10 @@ const CHECKS: Record<Relation, (gap: Gap, facts: RelationFacts) => boolean> = {
     anchor_need_from_member_stock: anchorNeedFromMemberStock,
     anchor_recommendation_from_member_stock: anchorRecommendationFromMemberStock,
     whole_unit_floor: wholeUnitFloor,
+    flagged_item_component: flaggedItemComponent,

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
type RmFacts = { months: number; firstPeriod?: string; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    return {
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
    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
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

exec
/bin/zsh -lc "sed -n '301,450p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    const coverA = (stock: number): number => Math.max(0, totalA + rowA.safety! - stock - (facts.openPoA?.get(gap.sku) ?? 0));
    const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
    // ID4 (rm-items): side A covers the need with its QC stock ("Di QC") apart from its stock; side B counts the QC stock in its one live GOOD total.
    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
    const aObeys = equals(gap.a, coverA(rowA.stock)) || (rowB.stock > rowA.stock && equals(gap.a, coverA(rowB.stock)));
    return aObeys && equals(gap.b, recommendationB);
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

/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO). Null when a field is missing. */
function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0));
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
    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.js";

export type { FetchLike } from "./api-client.js";

/**
 * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
 * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
 */
export type FgMonth = {
    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
};
export type FgResultRow = { sku: string; monthly: FgMonth[] };
export type RmMonth = { month: number; year: number; effective_need: number };
/**
 * `rm_slug` is the slug of the side A API row. Side A resolves it to the RM id (`src_type` RM, `src_id`), so an RM without
 * a barcode joins its `id:<uuid>` mapping row. The compare step never compares these three fields.
 */
export type RmResultRow = {
    sku: string; total_need: number | null; recommendation_quantity: number | null; monthly: RmMonth[];
    rm_slug?: string; src_type?: "RM"; src_id?: string | null;
    /**
     * Inputs of the value relations of the slice rules (T8), read from the same API row. `safety_stock`: planning safety stock;
     * `stock`: the paired FG stock of an anchor member (side A) or the current stock; `anchor_base` and `anchor_yield`: the
     * member Base before the whole-sheet rounding and the pieces per sheet (side A, anchor group members only).
     */
    safety_stock?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    /**
     * Q32: `anchor_stock` is the own stock of the row (`current_stock`: the KA stock, 250 in the dev analysis) and `paired_fg_stock`
     * is the stock of the paired FGs in sheets (3,772.43 there). `stock` keeps its meaning for the relations (the paired FG stock when it exists).
     */
    anchor_stock?: number; paired_fg_stock?: number;
    /** `total_need_horizon_effective` of the API row: the first months of the monthly list that `total_need` sums. Absent in an export made before T9 rerun 6. */
    total_horizon?: number;
};
/** `skipped_fg_forecast_mode`: the build refused the RM run because FG Forecast mode is active (code RM_RUN_FG_FORECAST_ACTIVE). */
export type RunState = "completed" | "skipped_fg_forecast_mode";
/** The run states are absent from an export made before Q1. */
export type ResultExport = {
    fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
    /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
    fg_others?: FgResultRow[];
    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
    settings?: ForecastSettingsFacts;
};
export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };

/** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";

export type ResultOptions = {
    startMonth: number;
    startYear: number;
    horizon: number;
    take?: number;
    /** Wait between two polls, in milliseconds. */
    pollMs?: number;
    maxPolls?: number;
    /** Page cap of each list read (default 1000 pages, 200,000 rows at the default take). */
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
};

type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "failed"; error?: string };
type Page<T> = { items: T[]; total: number };

// Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
type RawRmRow = {
    sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
    total_need_horizon_effective?: number;
    planning?: {
        total_need?: number; recommendation_quantity?: number; safety_stock?: number; monthly?: Array<{ month: number; year: number; effective_need: number }>;
        anchor?: { paired_fg_stock?: number | null; yield_per_anchor_unit?: number | null; base_recommendation_quantity?: number | null } | null;
    };
};

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** The optional fields of an RM row that the slice rules read. A field the API row lacks is left out, never read as 0. */
function relationInputs(row: RawRmRow): Pick<RmResultRow, "safety_stock" | "stock" | "anchor_base" | "anchor_yield" | "anchor_stock" | "paired_fg_stock" | "total_horizon"> {
    const anchor = row.planning?.anchor;
    const stock = finite(anchor?.paired_fg_stock) ? anchor.paired_fg_stock : row.current_stock;
    return {
        ...(finite(row.planning?.safety_stock) ? { safety_stock: row.planning.safety_stock } : {}),
        ...(finite(stock) ? { stock } : {}),
        ...(finite(row.current_stock) ? { anchor_stock: row.current_stock } : {}),
        ...(finite(row.total_need_horizon_effective) ? { total_horizon: row.total_need_horizon_effective } : {}),
        ...(finite(anchor?.paired_fg_stock) ? { paired_fg_stock: anchor.paired_fg_stock } : {}),
        ...(finite(anchor?.base_recommendation_quantity) ? { anchor_base: anchor.base_recommendation_quantity } : {}),
        ...(finite(anchor?.yield_per_anchor_unit) ? { anchor_yield: anchor.yield_per_anchor_unit } : {}),
    };
}

const DEFAULT_TAKE = 200;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_MAX_POLLS = 900;
const DEFAULT_MAX_PAGES = 1_000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts one run through the build's API and waits for its status. Throws on `failed` or when the poll limit ends. */
async function runAndWait(client: GateApiClient, label: "FG" | "RM", runPath: string, body: unknown, options: ResultOptions): Promise<void> {
    const sleep = options.sleep ?? defaultSleep;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const started = await client.post<RunStatus>(runPath, body);
    for (let poll = 0; poll < maxPolls; poll += 1) {
        const status = await client.get<RunStatus>(`${runPath}/${encodeURIComponent(started.jobId)}`);
        if (status.state === "completed") return;
        if (status.state === "failed") throw new Error(`Run ${label} gagal: ${status.error ?? "tanpa pesan"}`);
        await sleep(options.pollMs ?? DEFAULT_POLL_MS);
    }
    throw new Error(`Run ${label} tidak selesai setelah ${maxPolls} kali cek`);
}

function toFgResult(row: RawFgRow): FgResultRow {
    return {
        sku: skuOf(row),
        monthly: (row.monthly_data ?? []).map((entry) => ({
            month: entry.month as number, year: entry.year as number,
            base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
            ...m1ReadInputs(entry),
        })),
    };
}

/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
    return {
        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
    };
}

/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
}

/** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await client.get<Page<T>>(path, { ...query, page, take });
        rows.push(...result.items);
        if (result.items.length === 0 || rows.length >= result.total) return rows;

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
    }
    throw new Error(`Daftar ${path} tidak selesai setelah ${maxPages} halaman`);
}

const bySku = <T extends { sku: string }>(rows: T[]): T[] => rows.sort((left, right) => (left.sku < right.sku ? -1 : left.sku > right.sku ? 1 : 0));

/** A NULL code (an RM without a barcode) reads as the empty SKU, as side A data does; a missing key still throws. */
function skuOf(row: { sku?: string | null; fg_code?: string | null; rm_code?: string | null }): string {
    const sku = row.sku ?? row.fg_code ?? row.rm_code;
    if (sku === undefined && row.sku === undefined && row.fg_code === undefined && row.rm_code === undefined) {
        throw new Error("Baris forecast tanpa sku, fg_code, atau rm_code");
    }
    return sku ?? "";
}

/**
 * Result part of the gate (BR20, user D1): starts the FG run and the RM run through the API of one clone build,
 * waits for each, then reads FG Forecast (`GET /forecast`) and BOM need plus RM Recommendation (`GET /forecast/rm`).
 * The runs are the only writes of the tool; they change only the clone.
 */
export async function exportResults(client: GateApiClient, options: ResultOptions): Promise<ResultExport> {
    const take = options.take ?? DEFAULT_TAKE;
    const period = { start_month: options.startMonth, start_year: options.startYear, horizon: options.horizon };

    await runAndWait(client, "FG", "/forecast/run", period, options);
    let rmRun: RunState = "completed";
    try {
        await runAndWait(client, "RM", "/forecast/rm/run", period, options);
    } catch (error) {
        // Only this refusal of the RM run is skipped; the build then serves the RM planning of the active FG mode.
        if (!(error instanceof GateApiError && error.status === 409 && error.code === RM_RUN_FG_FORECAST_ACTIVE)) throw error;
        rmRun = "skipped_fg_forecast_mode";
    }

    const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
    const fgRows = await readAllPages<RawFgRow>(client, "/forecast", period, take, maxPages);
    const othersRows = await readAllPages<RawFgRow>(client, "/forecast", { ...period, is_others: "true" }, take, maxPages);
    const rmRows = await readAllPages<RawRmRow>(client, "/forecast/rm", period, take, maxPages);
    const settings = settingsFacts(await client.get<Partial<Record<keyof ForecastSettingsFacts, unknown>>>("/forecast/settings"));

    return {
        fg_run: "completed", rm_run: rmRun,
        fg: bySku(fgRows.map(toFgResult)),
        fg_others: bySku(othersRows.map(toFgResult)),
        ...(settings ? { settings } : {}),
        rm: bySku(rmRows.map((row) => ({
            sku: skuOf(row),
            ...(typeof row.rm_slug === "string" && row.rm_slug !== "" ? { rm_slug: row.rm_slug } : {}),
            ...relationInputs(row),
            total_need: row.planning?.total_need ?? row.total_need ?? null,
            recommendation_quantity: row.planning?.recommendation_quantity ?? row.recommendation_quantity ?? null,
            monthly: (row.planning?.monthly ?? []).map((entry) => ({ month: entry.month, year: entry.year, effective_need: entry.effective_need })),
        }))),
    };
}

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

/** Removes each GAP that the first matching row covers. `applied` counts the GAPs per row, rows with no match included. */
export function applyIntended(
    gaps: readonly Gap[], intended: readonly IntendedDifference[], context: IntendedContext = {},
): { gaps: Gap[]; applied: AppliedDifference[] } {
    const counts = new Map<IntendedDifference, number>(intended.map((row) => [row, 0]));
    const removed = new Map<IntendedDifference, RemovedValue[]>();
    const remaining: Gap[] = [];
    for (const gap of gaps) {
        const row = intended.find((candidate) => matches(candidate.rule, gap, context));
        if (row) {
            counts.set(row, (counts.get(row) ?? 0) + 1);
            if (row.rule.list_values === true) removed.set(row, [...(removed.get(row) ?? []), { sku: gap.sku, key: gap.key, field: gap.field, a: gap.a, b: gap.b }]);
        } else remaining.push(gap);
    }
    return {
        gaps: remaining,
        applied: intended.map((row) => ({ id: row.id, area: row.area, count: counts.get(row) ?? 0, ...(removed.has(row) ? { removed: removed.get(row)! } : {}) })),
    };
}

exec
/bin/zsh -lc 'cat docs/modules/item/release/README.md' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
> History note (S12b, 2026-12-18): this file names the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM) because it designs their removal. Read each hit of these terms as history.

# Item S12 — migration, FG and RM removal, release

Status: S12a implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-17-item-s12a.md); branch `feature/item-s12-release`, tier Full): `item:migrate` and `item:gate` (BR1–BR13, BR20, BR21). S12b implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12b.md); [plan](../../../plans/2026-12-18-item-s12b-removal.md), branch `feature/item-s12b-removal`; BR14–BR16, BR18, BR19). S12c-1 implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12c1.md); [plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md), PR #1012): the gate reads the intended differences of every earlier slice, 0 GAP on development clones in both modes ([gap analysis](gap-analysis.md)), and the [runbook](runbook.md) is written. S12c-2 (production clone rehearsal and final gate run) is planned. S12d designed.
Owner modules: script `apps/api/scripts/` (planned), every module that still reads FG or RM
Base path: none (no new endpoint expected)
Plans: [S12a](../../../plans/2026-12-17-item-s12a-migration-script.md) (approved 2026-12-17); S12b–S12d plans follow after S12a merges. Slice list: [slices-todo.md → S12](../slices-todo.md#s12--contract-and-release)

## Purpose

S12 is the last item slice. It moves the production data of the old FG and RM masters to items, removes the FG and
RM code, and ends with the `staging` → `main` release. After S12, every module uses items only.

## Problem and impact

- **Problem.** Production (`main`) has no item slice (D5). Every module on `staging` reads only rows with an `item_id`
  (ADR 0029). If `staging` goes to production without a data move, every moved screen is empty: no item, no stock,
  no issuance history, no recipe, no supplier, no open PO line.
- **Who has it.** Every production user of Inventory, Warehouse, Forecast, Purchase, QC, Prodev, Outlet, and the
  integration clients (POS, e-commerce).
- **Outcome.** One release moves production from FG and RM to items with no loss of data and no unexplained change
  of a result.
- **Success signal.** The release gate (slices-todo §6 Decision 2026-12-07 item 8): on one production clone, side A
  (`main` build) and side B (`staging` build after the script) agree per SKU on the data and per SKU and month on the
  results. Each difference is on the "intended differences" list of a slice.
- **Non-goals.** Item stock Follow-ups 4–7, 9, 10 (after S12, user 2026-12-17). QC lot inspection (PR #978). A new
  screen or endpoint. Organization or tenant isolation (`AGENTS.md` → Open decisions).
- **Affected.** Database (24 dual-key tables, about 20 legacy tables), API (about 111 pure legacy files, about 58
  item-world files that still read legacy tables), web (about 190 legacy files), `@erp/shared` (about 40 files),
  scripts, seeds, about 380 test files.

## Codebase findings

### Production data shape (development database `flamboyan`, schema of `main`, 178 migrations, 2026-12-17)

- No `items` table exists. Production has no item, item stock, item issuance, item recipe, or item supplier. [Certain]
- Legacy rows: 374 FG, 465 RM (464 live; 77 paired with an FG), 11,060 `fg_issuances`, 6,346 `fg_stocks`, 6,255
  `rm_stocks`, 3,982 `stock_movements`, 3,472 `forecasts`, 2,437 `fg_safety_stocks`, 255 `fg_recipes` with 1,282
  lines, 677 `supplier_materials`, 123 `purchase_orders` with 607 lines, 242 `rm_work_orders`, 2,048
  `stock_opname_items`. [Certain]
- Old stock is a monthly snapshot per item, location, condition, and month (`fg_stocks`, `rm_stocks`, periods
  2026-04 to 2026-12, GOOD only in the development data). Item stock is a live balance plus a ledger (ADR 0023). [Certain]
- SKU map (FG code or RM barcode = SKU, item README BR3): 77 paired RM have RM barcode = FG code (D4: they map to
  the FG item). 8 FG codes equal the barcode of an RM that is not their pair. 2 RM have no barcode. `items.sku` is
  unique across types (`schema.prisma` model `Item`). [Certain]
- 6 category names exist in both `finish_good_categories` (30) and `raw_mat_categories` (36). Items use one
  `item_categories` list. [Certain]
- No open legacy transfer; 5 legacy opnames, all POSTED. [Certain, development data only]

### Schema (`apps/api/prisma/schema.prisma`, migrations)

- 24 tables hold an old key and `item_id` with CHECK `num_nonnulls(<old>, item_id) = 1` (ADR 0029): forecast (3),
  RM planning (12), PO and QC (3), prodev and discontinue (5), `stock_transfer_items`, `stock_opname_items`.
  Migrations `20261208120000`, `20261209120000`, `20261214140000`, `20261216150000`, `20261204050731`,
  `20261204192014`. [Certain]
- Legacy tables with an item-world twin: `fg_recipes`/`fg_recipe_items` → production recipe; `fg_stocks`/`rm_stocks`
  → `item_stock_balances`; `stock_movements` → `item_stock_movements`; `stock_condition_documents` → item condition
  documents; `supplier_materials` → `item_suppliers`; `fg_issuances`/`rm_issuances` → `item_issuances`. [Certain]
- Legacy tables with no item twin: `purchase_approval_corrections.anchor_rm_id`, `rm_anchor_group_items` (anchor
  groups were removed in S3b), `qc_handover_items.fg_id` (handover removed, #925), `forecast_config_histories`
  (audit, polymorphic). [Certain]
- `items.size_id` → `finish_good_sizes`: the size table stays (F3). [Certain]
- `purchase_receipt_items.stock_movement_id` → `stock_movements` (Restrict), with a CHECK that also covers
  `item_stock_movement_id` (`20261215100000_qc_item_flow_penyerahan`). [Certain]
- Pair objects still live: `raw_materials.paired_fg_id`, function `fg_rm_pair_invariant_check()`, triggers
  `fg_rm_pair_invariant_rm` and `fg_rm_pair_invariant_fg` (`20261112090000`), column
  `finish_goods.count_fg_stock_in_rm_planning` (`20261112150000`). [Certain]
- No item table has an FK to `finish_goods` or `raw_materials`. [Certain]

### Code

- Pure legacy API: `inventory/fg` (39 files), `inventory/rm` (26), `inventory/issuance/{fg,rm}` (22),
  `inventory/stock-condition`, `master/fg-category`, `master/rm-category`, `queues/fg-sheet.queue.ts`, the FG and RM
  part of `sheet-failure-cleanup`. Queues `FG_SHEET_SYNC`, `FG_IMPORT`, `RM_IMPORT`, `RM_SHEET_SYNC`,
  `FG_ISSUANCE_IMPORT`, `RM_ISSUANCE_IMPORT`. Keys `packages/shared/src/rbac/permissions.ts:49-76`. [Certain]
- Must move before a delete: the issuance channel code (item issuance uses it), the generic stock-condition schemas
  (about 8 web files), `lib/stock-ledger.ts` (legacy ledger used by transfer, opname, receipt, QC),
  `MOVEMENT_ENTITY_TYPE`, `DEFAULT_RM_Z_VALUE`, `PAIR_UNIT_LOCKED`, the supplier part of sheet-failure cleanup. [Certain]
- About 58 item-world API files still read legacy tables, and 42 files carry the old-row filter
  (`item_id IS NOT NULL`). After S12 the filter is redundant. [Certain]
- No arch test freezes the legacy tables today. [Certain]
- Seeds: `prisma/seed.ts` and `prisma/seed-data/{fg,rm,fg-stocks,rm-stocks,fg-issuances,fg-recipes}.json` load the
  legacy tables. [Certain]

### Practice

- Practice: load masters first, then opening balances per item and warehouse at the cutover, then reconcile with
  record counts and control totals against the source after each stage. Keep the old system data read-only.
  [ERPNext: validate the migration](https://docs.frappe.io/erpnext/validate-the-migration),
  [ERPNext: accounting migration overview](https://docs.frappe.io/erpnext/accounting-migration-overview)
- Practice: expand, migrate data, then contract in a separate step. Drop an old column only when no running code
  reads it. [Prisma: data migration](https://www.prisma.io/docs/guides/data-migration),
  [GitLab: dropping columns](https://archives.docs.gitlab.com/14.10/ee/development/database/avoiding_downtime_in_migrations.html)

## Scope

Sub-slices, one PR each into `staging` (user 2026-12-17, Q7). Release 1 ships S12a–S12c; release 2 ships S12d (Q6).

| Sub-slice | Content | Rules | Release |
|---|---|---|---|
| S12a | Migration script with dry run and mapping file, pair removal step 1, release gate tool | BR1–BR13 | 1 |
| S12b | Removal of the FG and RM code (API, web, `@erp/shared`, queues, category endpoints and pickers, sheet sync), frozen-table arch test, permission key copy, item seeds, pair code (step 2 code part), docs and terms | BR14–BR16, BR18, BR19 | 1 |
| S12c | Runbook, rehearsal on a fresh production clone, release gate run and GAP report. S12c-1 (implemented): gate rules of the earlier slices, GAP analysis on development clones, [runbook](runbook.md). S12c-2 (planned): production clone rehearsal and final gate run | BR13, BR20, BR21 | 1 |
| S12d | Contract migration: drop old keys, the CHECKs that name them, the pair column, triggers, function, and `count_fg_stock_in_rm_planning` | BR17 | 2 |

Out of scope:
- A drop of the frozen legacy tables: a later job (Q3).
- Item stock Follow-ups 4–7, 9, 10: after S12 (user 2026-12-17).
- A UI for the stock history before the cutover: the frozen legacy tables hold it (Q5).
- QC lot inspection (PR #978); organization or tenant isolation.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The script creates one item per FG and per RM, with SKU = FG code (type FG) or RM barcode (type RM). A soft-deleted FG or RM becomes an item in Trash with the same `deleted_at`. | User Q1; item README BR3 | script | draft |
| BR2 | A paired RM gets no item of its own. Every row of the paired RM maps to the FG item with the same SKU (D4). | D4 (user 2026-12-16) | script | draft |
| BR3 | The script writes nothing while any blocker is open. Blockers: a SKU used by two items, an RM without a barcode, an FG with status PENDING, an item with suppliers but no preferred row, an item with more than 5 suppliers, a unique-key collision after the map, and any other old value that breaks an item rule (Q18), for example a SKU that fails `ItemSkuSchema` (`packages/shared/src/item/item.schema.ts:36`). The dry run lists every blocker. A mapping file resolves each one, except an issuance collision of an FG and its paired RM, which the user fixes in the old system before the cutover; the script never guesses. | User Q4, Q11, Q18, Q20 | script | draft |
| BR4 | FG status maps ACTIVE → ACTIVE, NEW_LAUNCHING → NEW_LAUNCHING, DISCONTINUE → DISCONTINUE, FAVOURITE → ACTIVE. PENDING is a blocker (BR3). | User Q11 | script | draft |
| BR5 | One item category exists per category name, compared case-insensitive after trim. FG and RM categories with the same name become one item category. | User Q8 | script | draft |
| BR6 | Item fields come from the old master: name, unit, description, `is_others`; FG also size and gender; RM also `min_stock`. `plan_purchase` is true for an FG that has a paired RM, false for every other FG. | `schema.prisma` models `FinishGood`, `RawMaterial`, `Item`; user Q17 | script | draft |
| BR7 | Each `supplier_materials` row becomes an `item_suppliers` row of the mapped item with the same supplier, price, currency, MOQ, lead time, and preferred flag. | User Q2 | script | draft |
| BR8 | Each FG recipe becomes the production recipe of its FG item. Each line keeps its quantity and size flag; its component is the mapped item (a paired RM maps to the FG item, BR2); its unit is the component item unit (F1 default). A line whose component maps to the recipe's own item is dropped; a recipe with no line left is not created. | User Q2, Q19; F1; CHECK `production_recipe_lines_not_self_check` | script | draft |
| BR9 | For each item, Warehouse or outlet, and condition with a nonzero balance in the cutover month of `fg_stocks` or `rm_stocks`, the script posts one IN movement of that balance at the cutover time with the reason "Migrasi saldo". A negative balance is a blocker (BR3). Older months are not copied. | User Q5; ADR 0023 | script | draft |
| BR10 | Each `fg_issuances` and `rm_issuances` row becomes an `item_issuances` row with the same channel, year, month, quantity, and lock state. | User Q2 | script | draft |
| BR11 | On every table of ADR 0029, the script sets `item_id` and `item_type` from the old key by the map of BR1 and BR2 and clears the old key in the same row (CHECK `*_owner_check`: one owner per row, ADR 0029 item 3). The report file keeps the map of every old id to its item. Exception: lines of legacy transfer and opname documents (`stock_domain` = LEGACY) stay as they are, frozen history with their old keys. | User Q2, Q21, Q22; ADR 0029 items 3, 7 | script | draft |
| BR12 | The script refuses to start when any item-world table holds a row, or when a legacy transfer, opname, or condition document is not closed. | User Q9, Q10 | script | draft |
| BR13 | The script runs in one database transaction: a failure writes nothing. It prints record counts and control totals (quantity sums) per stage for the source and the target. | User Q10; ERPNext validate the migration | script | draft |
| BR14 | S12b removes every reader and writer of the legacy tables from the API, web, `@erp/shared`, queues, scripts, and tests. An arch test refuses any new reference to a legacy table or delegate. The legacy tables stay in the database, frozen. Allowed readers: the S12a scripts, test setup and migration tests, the three history readers of Q23, the integration stock document id check (no reuse of a pre-cutover movement id), the warehouse role-change guard (a warehouse with legacy stock movements keeps its role, as before S12b; S12d decides), and the single legacy-rows test helper (seed, cleanup, and read-back assertions of tests that guard a rule still in force; every use marked OLD-ROW or FK-GUARD, plan note N8). | User Q3; brief S12 items 3, 7, 8, 9 | arch test | implemented (S12b, [plan](../../../plans/2026-12-18-item-s12b-removal.md)) |
| BR15 | Each role that holds a legacy key holds the matching item key of the ADR 0031 Key map after release 1; then the legacy keys are removed. No key outside the map is added. | User Q12; ADR 0031 | migrations | implemented (S12b) |
| BR16 | The development seed loads the same seed data into items, item stock, item issuance, production recipes, and item suppliers, not into the legacy tables. | User Q14 | seed | implemented (S12b) |
| BR17 | S12d drops the old key columns (except on `stock_transfer_items` and `stock_opname_items`, whose LEGACY lines keep them, Q21), the CHECKs that name them, `raw_materials.paired_fg_id`, the pair triggers and function, and `finish_goods.count_fg_stock_in_rm_planning`. It runs only after release 1 is stable and the user signs off in writing. The migration aborts when any ADR 0029 row still has `item_id` NULL. | User Q6, Q15; brief S12 items 3, 5 | migration | draft |
| BR18 | The pair docs (`docs/modules/forecast/paired-fg-stock/`, `docs/modules/qc/handover-to-fg/`, `docs/testing/fg-paired-rm-fe-uit.md`) are marked history. | Brief S12 item 4 | docs | implemented (S12b) |
| BR19 | "FG item" and "RM item" stay as item types. The terms of the old masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM) are removed or marked history in `docs/product-context.md` and the module docs. | User Q16 | docs | implemented (S12b) |
| BR20 | The release gate tool reads data in a read-only transaction and writes nothing except the forecast runs it starts on the clone builds. It exports, per SKU, the master, stock per Warehouse and condition, issuance per month, recipe lines, suppliers, open PO lines, and Work Orders, and per SKU and month the FG Forecast, BOM need, and RM Recommendation, from side A (`main` build) and side B (`staging` build after the script) on one clone. Each difference not on the intended differences list is a GAP. | User Q13; slices-todo §6 item 8 | tool | draft |
| BR21 | A GAP blocks release 1 until it is fixed or the user adds it to the intended differences list. | slices-todo §6 item 8 | runbook | draft |

## Acceptance criteria

SKUs below are examples in the shape of the development data.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG `GOR-30` (code `GOR-30`, ACTIVE) and RM barcode `BTL-30`, when the script runs, then item FG `GOR-30` and item RM `BTL-30` exist | `/item/fg`, `/item/rm` | script test |
| AC2 | BR1 | Given RM `LBL-OLD` soft-deleted on 2026-10-01, when the script runs, then item RM `LBL-OLD` is in Trash with `deleted_at` 2026-10-01 | item Trash | script test |
| AC3 | BR2 | Given FG `A30-GOR` and its paired RM with barcode `A30-GOR` holding 40 GOOD at `grm-prd`, when the script runs, then one item `A30-GOR` (FG) exists and it holds 40 GOOD at `grm-prd` | `/warehouse/stock` | script test |
| AC4 | BR3 | Given FG `A10M-GOR` and an unpaired RM with barcode `A10M-GOR`, and no mapping row, when the script runs, then it writes nothing and lists the blocker "SKU A10M-GOR dipakai FG dan RM" | - | script test |
| AC5 | BR3 | Given the AC4 data and a mapping row that gives the RM the SKU `A10M-GOR-AT`, when the script runs, then items `A10M-GOR` (FG) and `A10M-GOR-AT` (RM) exist | - | script test |
| AC6 | BR3 | Given an RM without a barcode and no mapping row, when the dry run runs, then the RM is listed as a blocker and no row is written | - | script test |
| AC7 | BR3, BR7 | Given RM `ALK-96` with 2 supplier rows and none preferred, and no mapping row, when the script runs, then it refuses and lists `ALK-96` | - | script test |
| AC8 | BR4 | Given FG `FAV-50` with status FAVOURITE, when the script runs, then item `FAV-50` has status ACTIVE | `/item/fg` | script test |
| AC9 | BR4 | Given FG `NEW-50` with status PENDING and no mapping row, when the script runs, then it refuses and lists `NEW-50` | - | script test |
| AC10 | BR5 | Given FG category "Botol" and RM category " botol ", when the script runs, then one item category "Botol" exists and both items use it | - | script test |
| AC11 | BR6 | Given FG `A30-GOR` with a paired RM and FG `B30-SUN` without one, when the script runs, then `A30-GOR` has "Rencanakan Pembelian" = Ya and `B30-SUN` has Tidak | FG item detail | script test |
| AC12 | BR7 | Given RM `BTL-30` with supplier `SUP-1` at 1,500.0000 IDR, MOQ 1,000, lead time 14, preferred, when the script runs, then item `BTL-30` has one supplier row with the same values | RM item detail | script test |
| AC13 | BR8 | Given the FG recipe of `GOR-30` with lines `BTL-30` × 1 and `A30-GOR`-paired RM × 1, when the script runs, then the recipe of item `GOR-30` has lines `BTL-30` × 1 PCS and `A30-GOR` × 1 in the unit of item `A30-GOR` | `/production/recipe` | script test |
| AC34 | BR8 | Given the FG recipe of `GS15-B5` with lines `GS15-B5` (its paired RM) × 1 and `KEM-GIF` × 1, and the recipe of `KEM-GIF` with only its paired RM line, when the script runs, then item `GS15-B5` has one line `KEM-GIF` × 1 and item `KEM-GIF` has no recipe | `/production/recipe` | script test |
| AC14 | BR9 | Given `fg_stocks` of `GOR-30` at `gfg-bdg` GOOD: 2026-11 = 30, 2026-12 = 12, and the cutover in 2026-12, when the script runs, then item `GOR-30` has GOOD 12 at `gfg-bdg` from one movement "Migrasi saldo", and no movement for 2026-11 | Kartu Stok | script test |
| AC15 | BR9 | Given a zero balance of `BTL-30` at `grm-kdn` in the cutover month, when the script runs, then no movement exists for that pair | - | script test |
| AC16 | BR9, BR3 | Given an FG GOOD balance of −5 for `GOR-30` at `gfg-bdg` in the cutover month, when the script runs, then it refuses and lists the row (RM stock cannot be negative: CHECK `rm_stocks_qty_nonnegative_check`) | - | script test |
| AC17 | BR10 | Given `fg_issuances` of `GOR-30`, channel Online, 2026-11, qty 120, locked, when the script runs, then `item_issuances` holds `GOR-30`, Online, 2026-11, 120, locked | item issuance | script test |
| AC18 | BR11 | Given a `forecasts` row of FG `GOR-30` for 2027-01 with `item_id` NULL, when the script runs, then the row has the `item_id` of item `GOR-30`, its `fg_id` is NULL, and the report maps the old FG id to item `GOR-30` | `/forecast` | script test |
| AC35 | BR11 | Given a POSTED legacy opname line of FG `GOR-30` (`stock_domain` LEGACY), when the script runs, then the line keeps `entity_id` and `item_id` stays NULL | - | script test |
| AC19 | BR11, BR3 | Given legacy rows whose old unique keys hold (for example `paired_fg_id` unique, `purchase_order_items` unique `(po_id, rm_id)`), when the dry run runs the collision guard on every ADR 0029 mirror key, then it lists no false collision; a constructed collision on a mirror key is listed with its table and key (S12a T8: a real collision cannot arise from legacy data, because the map is injective and item rows cannot exist before the run, BR12) | - | script test |
| AC20 | BR12 | Given one item exists, when the script runs, then it refuses with "Tabel item sudah berisi" and writes nothing | - | script test |
| AC21 | BR12 | Given a legacy transfer in status SENT, when the script runs, then it refuses and lists the transfer number | - | script test |
| AC22 | BR13 | Given a database failure in the stock stage, when the script runs, then no item, item stock, or `item_id` value exists afterwards | - | script test |
| AC23 | BR13 | Given 374 FG and 465 RM with 77 paired, when the script runs, then the report shows 762 items (374 FG, 388 RM) and equal quantity sums for source and target stock | - | script test |
| AC24 | BR14 | Given a source file that queries `prisma.finishGood`, when the arch tests run, then the frozen-table arch test fails and names the file | - | arch test |
| AC25 | BR15 | Given a role with `inventory:fg-stock:read` and no item stock key, when every release 1 migration runs, then the role holds `warehouse:item-stock:fg:read` and not `inventory:fg-stock:read` | role editor | migration test |
| AC26 | BR15 | Given a role with `inventory:rm-forecast:write` only, when the migrations run, then the role holds no `inventory:` key and did not get `forecast:settings` | - | migration test |
| AC27 | BR16 | Given an empty development database, when the seed runs, then items, item stock, and item issuance hold the seed rows and `finish_goods` is empty | - | seed check |
| AC28 | BR17 | Given one `forecasts` row with `item_id` NULL, when the S12d migration runs, then it aborts and drops nothing | - | migration test |
| AC29 | BR17 | Given every ADR 0029 row has an `item_id`, when the S12d migration runs, then `fg_id` is gone from `forecasts` and the pair triggers are gone | - | migration test |
| AC30 | BR20 | Given side A shows GOOD 12 and side B shows GOOD 12 for `GOR-30` at `gfg-bdg`, when the gate tool runs, then no GAP is reported for that row | - | tool test |
| AC31 | BR20, BR21 | Given side B shows an FG Forecast of 95 and side A 100 for `GOR-30` in 2027-01, and no intended difference covers it, when the gate tool runs, then one GAP is reported and the release is blocked | - | tool test, QA black box |
| AC32 | BR18 | Given S12b is merged, when a reader opens `docs/modules/forecast/paired-fg-stock/README.md`, then its first line says the pair is history (removed in S12) | - | QA black box (docs) |
| AC33 | BR19 | Given S12b is merged, when `rg -i "daftar produk\|barcode rm\|paired rm"` runs on `docs/product-context.md`, then each hit is inside a history note | - | QA black box (docs) |

QA scope: report needed: black box AC1–AC35 on a production clone (S12c), white box BR1–BR21.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double run | The script runs a second time after a success | Refused by BR12; nothing changes | BR12 | script test | planned |
| AB2 | Partial write | The process stops in the middle | One transaction: nothing is written | BR13 | script test | planned |
| AB3 | Tampered mapping file | A mapping row gives a SKU with a formula prefix, a SKU already used, or a code that is not a blocker | The row is refused with its line number; nothing is written | BR3 | script test | planned |
| AB4 | Key escalation | The key map adds a key that the role did not have an equivalent for | Only mapped keys are added; a role without a legacy key does not change | BR15 | migration test | implemented (S12b) |
| AB5 | Stock inflation | A mapped pair sums the stock of the FG and its paired RM twice at one location | Source and target control totals must be equal, else the script refuses | BR9, BR13 | script test | planned |
| AB6 | Gate writes | The gate data export changes data on a clone or on production | The export SQL runs in a `READ ONLY` transaction; the only writes are the forecast runs that the tool starts through the API of each clone build (user D1); the tool refuses a database or API URL that is not on its clone allow list | BR20 | tool test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Legacy tables frozen, not deleted; items from soft-deleted FG/RM go to Trash | User Q3; ASSUMPTION A1 |
| D12 | The script changes no document status; open legacy documents block it (no automatic cancel) | User Q9 |
| D13 | Target unique keys and CHECKs stay the final guard; S12d adds NOT NULL on `item_id` and a `DO` block guard | data.md §7 |
| D14 | One transaction for every write; the precondition reads and the writes run in it, so no check-then-act gap | User Q10; ADR 0031 item 2 |
| D09 | No `await` in a loop over rows: set-based SQL per stage, stock in chunks of 500 | ADR 0031 item 3 |
| S02 | One activity log row per script run with the counts | flow.md §2 |
| S09 | No organization boundary: the script moves every row | `AGENTS.md` → Open decisions |
| H06 | Breaking for API clients that still call `/inventory/*`: removed in S12b; Rollout note | flow.md §3 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Brief 2026-12-17; slices-todo §6 item 8 |
| C2 | Actors, permissions, scope | Clear | BR15 (Q12); the script and gate are run by the deployer (user owns deploy) |
| C3 | Scope and non-goals | Clear | Q3, Q5, Q6, Q7 |
| C4 | Rules and examples | Clear | BR1–BR21, AC1–AC35 |
| C5 | Data, lifecycle, delete strategy | Clear | Q3 (freeze), Q5 (opening balance), BR1 (Trash) |
| C6 | States and transitions | Clear | Q9 (open documents), Q11 (status map) |
| C7 | UX flow and list mode | N/A | No new screen; S12b removes legacy screens and menus |
| C8 | Edge, failure, and abuse cases | Clear | Q10, AB1–AB6 |
| C9 | Integrations and background work | Clear | Sheet sync removal (2026-12-07); queue drain and integration breaking changes go to the Rollout notes |
| C10 | Non-functional, privacy, compliance | Clear | BR13 control totals; stock invariant AB5; no personal data moves |
| C11 | Impact on modules and the contract | Clear | Codebase findings |
| C12 | Terminology | Clear | Q16 |
| C13 | Completion signal | Clear | AC1–AC35; release gate BR20, BR21 |

## Clarifications

### Session 2026-12-17

- Q1: Source of the items on production at the S12 release? → A: The script creates items from FG and RM
  (SKU = FG code or RM barcode) and moves the data (user). Applied: BR1. This replaces the 2026-11-30 "fresh start"
  note for production; the 2026-12-07 standby script decision holds.
- Q2: Which data sets does the script move? → A: All: masters with suppliers and recipes, stock balance per
  Warehouse, issuance history, `item_id` on the ADR 0029 tables ("Semua pokoknya") (user). Applied: BR7–BR11.
- Q3: End shape of `finish_goods`, `raw_materials`, and the other legacy tables? → A: Freeze them; drop later in its
  own job (user). Applied: BR14.
- Q4: SKU collisions (8 FG code = unpaired RM barcode, 2 RM without a barcode)? → A: A mapping file is required; the
  script refuses without it (user). Applied: BR3.
- Q5: Stock history depth? → A: Opening balance at the cutover only (user). Applied: BR9.
- Q6: Release shape? → A: Two releases: release 1 with the code and the script in a maintenance window; release 2
  with the contract migration (user). Applied: Scope, BR17.
- Q7: Sub-slice split? → A: Four sub-slices S12a–S12d (user). Applied: Scope.
- Q8: Category names in both lists? → A: Merge by name (user). Applied: BR5.
- Q9: Open legacy documents at the cutover? → A: The script refuses (user). Applied: BR12.
- Q10: Script failure? → A: One transaction; refuse when items exist (user). Applied: BR12, BR13.
- Q11: FG status PENDING and FAVOURITE? → A: FAVOURITE → ACTIVE; PENDING is a blocker (user). Applied: BR4.
- Q12: Role permissions on production? → A: A migration copies the mapped item keys and removes the legacy keys
  (user). Applied: BR15.
- Q13: Release gate method? → A: An automated read-only comparison tool (user). Applied: BR20.
- Q14: Development seed? → A: Convert it to an item seed (user). Applied: BR16.
- Q15: When can release 2 run? → A: After release 1 is stable and the user signs off (user). Applied: BR17.
- Q16: Terms? → A: "FG item" and "RM item" stay; old master terms go (user). Applied: BR19.
- Q17: `plan_purchase` on FG items? → A: True for an FG with a paired RM (user). Applied: BR6.
- Q18: Old data that breaks an item rule? → A: Blocker, resolved in the mapping file (user). Applied: BR3.
- D1 (design): Where does the gate tool read the results? → A: Through the API of each running build (user).
  Applied: flow.md §4, ADR 0031 item 6.
- Q19 (design review r1): Paired FG recipes hold their own paired RM (77 recipes in dev; 9 hold only that line). After D4
  that line points to the recipe's own item. → A: Drop the self line; a recipe with no line left is not created (user).
  Applied: BR8, AC34, data.md ID6.
- Q20 (design review r1): An FG and its paired RM with issuance in the same channel and month? → A: Blocker; the user
  fixes it in the old system before the cutover; no sum (user). Applied: BR3.
- Q21 (S12a build, T6 report): Lines of legacy opname and transfer documents cannot take an `item_id`
  (CHECK `*_identity_check` allows it only on `stock_domain` ITEM; dev: 2,048 LEGACY opname lines). → A: Freeze them as
  history; the script does not touch them; S12d keeps their old key columns (user). Applied: BR11, BR17, AC35.
- Q22 (S12a build, T12 report): 22 CHECKs `*_owner_check` hold `num_nonnulls(<old key>, item_id) = 1`, so a row
  cannot keep its old key next to `item_id`. → A: Swap the keys in the same row; the report JSON keeps the map of old
  ids to items; the frozen legacy tables keep the SKU link (user). Applied: BR11, AC18.
- Q23 (S12b plan, 2026-12-18): History screens of legacy transfer and opname documents show item names from the frozen
  tables. → A: Keep the names; the three history readers (`warehouse/stock-opname/stock-opname.shared.ts`,
  `warehouse/stock-opname/plan/plan.service.ts`, `warehouse/transfer/internal/transfer.shared.ts`) stay on the arch test
  allowlist (user). Applied: BR14.
- Q24 (S12b plan): Reverse of a PO receipt posted before the cutover (its stock was in `rm_stocks`)? → A: Refused with a
  clear message; corrections use an item stock adjustment (user).
- Q25 (S12b plan): `apps/api/scripts/benchmark/` and `scripts/repair-forecast-percentage-data.ts`? → A: Delete both; a
  benchmark on items is a deferred follow-up (user).
- Q26 (S12c-1 T7, X2): A paired RM's stock counts in its FG item stock, so the FG Forecast of a gift set drops
  (GS15-P 156 → 0 with 3,320 in stock)? → A: Accept; one good, one stock (user). Applied: data.md §8 ID7.
- Q27 (S12c-1 T7, X5): The anchor conversion of Kertas Absorb is not migrated, so the KA need is 4.09 times too high? → A:
  The script creates the KA unit conversion and sets the KT recipe line unit from the frozen anchor group rows (user).
  Applied: plan S12c-1 T8b.
- Q28 (S12c-1 T7, Y2): 72 of 77 paired items are Others (FG flag) and the RM run skips them? → A: Fix the RM run: it plans
  an FG item with "Rencanakan Pembelian" even when Others; its FG Forecast stays by hand (user). Applied: rm-items BR26,
  plan S12c-1 T8c.
- Q29 (S12c-1 T7, X1, Y3): Whole-unit floor of recipe lines on `main`, and KA need 0 in RM Issuance mode without anchor
  groups? → A: Intended (user). Applied: rm-items ID6, ID1.
- Q30 (S12c-1 T9b): The legacy KT recipe line of an anchor member stores a rounded KG quantity (KTP-PEL 0.001724 while
  its anchor yield is 240 pieces per sheet, 1/240 = 0.004167)? → A: The script sets the KT line to the piece unit of the
  KA conversion with quantity 1, derived from the anchor yield, for every anchor member (user). Applied: plan T8d. The release gate treats each such corrected line as intended and lists it with the old and the new value in a "Corrected lines (Q30)" table of the GAP report (dev: KTP-PEL 0.001724 → 1 piece = 1/240 sheet), so a wrong legacy value stays visible to the reviewer (S12c-1 T8h).
- Q31 (S12c-1 T9b): `main` subtracts the open PO of KT anchor members before it derives the KA need; items do not
  (KA-0.6MM +1,382 KG)? → A: Defect; the item BOM need nets the open PO of a KT item before it derives the KA need
  (user). Applied: plan T8e.
- Q32 (S12c-1 T9): In RM Issuance mode a KT anchor member has need 0 on items (own issuance 0), while `main` forced the
  BOM path? → A: Intended (production runs the FG Forecast mode); the runbook notes that a switch to RM Issuance mode
  gives KT need 0 until KT issuance exists (user). Applied: rm-items ID1, plan T8f, runbook.
- Q33 (S12c-2 T6): The production server holds three deployments (`mandalika`, `flamboyan`, `performance`) on the same
  `main` build. Which ones does the rehearsal cover? → A: All three, one at a time, in that order; each gets its own dump,
  dry run, mapping file, apply, and gate run; release 1 may be decided per deployment (user 2026-12-19). Applied: plan
  S12c-2 N13.
- Q34 (S12c-2 T13, `mandalika` dry run, 17 blockers): (a) 8 `SKU_COLLISION` rows (`A10M-CHA`, `A10M-GOR`, `A10M-HOL`,
  `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`, `PB15-HS`): the RM is the same product as the FG? → A: Yes, an FG
  that is also used as RM (user). The mapping file cannot create a pair. The rehearsal pairs them on both clones with
  the `main` endpoint `POST /inventory/fg/:slug/paired-rm` (mode `EXISTING`) before the migrations (plan N8 choice 2);
  the runbook adds the step "pair these 8 SKUs in the old system before the window". (b) 2 `SKU_MISSING`: the RM
  "FRAGRANCE OIL LADY BOSS" in Trash → `FO-LAD-OLD`; "KERTAS 2ML FEELING GOOD EXTRAIT DE PARFUM" → `PB2E-FEE-JJX`.
  (c) 3 `SUPPLIER_NO_PREFERRED`: each item has one supplier; it becomes the preferred supplier. (d) 4
  `SUPPLIER_LEAD_TIME_INVALID` (lead time 0): empty (`-`); the planner sets it later in the item master (user 2026-12-19).
- Q35 (S12c-2 T14, `mandalika` gate): (P) production mode, 74 GAP on the components of FG items with "Rencanakan
  Pembelian" (the 8 new pairs of Q34, GS15-B5, GS15-W): items allocate the gross forecast against the stock and then the
  open PO before the need goes to the components (rm-items BR26a, `recipe-bom.item.shared.ts:240`); `main` passes the final
  forecast. (R) RM Issuance mode, 3 GAP (`A10M-HOL-EX`, `A10M-UNS`, `GS15-B`): a paired FG without
  `count_fg_stock_in_rm_planning` counts its own item stock (rm-items ID5); `main` planned the paired RM with stock 0.
  Intended? → A: Both intended; the gate gets one value rule per class (user 2026-12-19). Applied: plan S12c-2 T15.
- Q36 (S12c-2 T13, `performance` dry run, 8 `SKU_COLLISION`: `GB-3ML`, `KT-PP`, `MB100XJ-HM`, `MB100XJ-PM`, `MBC-XJ100M`,
  `PP-01`, `SP100XJ`, `SPRG-FP100`; each FG recipe is its own RM × 1): → A: Pair them as in Q34 (one item per SKU). Three
  differ in unit (`GB-3ML` FG ML / RM CC, `KT-PP` and `PP-01` FG PCS / RM CC): set PCS on both sides first, because `main`
  refuses a pair with two units (`pair-invariant.shared.ts:32`) (user 2026-12-19). The rehearsal runs the same unit SQL on
  both clones, then the `main` pair endpoint; the runbook adds "set the unit, then pair" before the window.
- Q37 (S12c-2 T14, `performance` gate): (O) `GB-3ML`: the FG is Others and its paired RM is not; the item takes Others
  from the FG, so its safety is the usage average × `safety_percentage` 0 = 0 (recommendation 1670.67 on `main`, 1245 on
  items). → A: Data fix: bottles and bought materials are not Others; remove the Others flag of every paired FG whose RM
  is not Others in `performance` (17 FG) before the window (user 2026-12-19). No gate rule. The `mandalika` pairs of this
  shape (73, mostly KT testers) stay as they are (Q28) and give no GAP. (S) `PP60ABS-URB`: a paired FG in NEW_LAUNCHING;
  items count the item's own issuance whatever its status (rm-items BR24), `main` skips the issuance of an FG outside
  ACTIVE and FAVOURITE (safety 0 → 0.33). → A: Intended; the gate gets a value rule (user 2026-12-19). Also decided
  without a new question: `master.category` case merge is data.md ID3 (Q8), and the BOM need rows with MODEL M1 are
  rm-items ID6 (X1); both get a gate rule. Applied: plan S12c-2 T15.
- ASSUMPTION A1: A soft-deleted FG or RM becomes an item in Trash (BR1), so its history rows keep an owner. The
  start bundle shows it.
- ASSUMPTION A2: The cutover month is the month of the cutover time; the location id of `fg_stocks`/`rm_stocks` maps to
  the same Warehouse or outlet id in item stock. The start bundle shows it.
- ASSUMPTION A3: The legacy tables without an item twin (`purchase_approval_corrections.anchor_rm_id`,
  `rm_anchor_group_items`, `qc_handover_items`, `forecast_config_histories`, sheet failure tables) stay frozen like
  the other legacy tables. The start bundle shows it.
- ASSUMPTION A4: Deploy mechanics (maintenance window, queue drain, who runs the script) are Rollout notes for the
  user; the design does not choose them.

## Ready

Ready: 2026-12-17, user (Mikael) — the Definition of Ready holds (`feature-discovery` step 7).

### SA hand-off note (2026-12-17)

- SA executor: claude:claude-opus-5-5 (this session, orchestrator).
- Self-review SA: every BR has at least one AC (BR1–BR21 → AC1–AC33); each rejecting rule has a negative example
  (AC4, AC6, AC7, AC9, AC16, AC19–AC21, AC28, AC31); no screen element (no `ui.md`: S12 adds no screen). Result: pass.
- Open for ARC: (1) the legacy tables must stay in `schema.prisma` (or an equivalent) so that `migrate dev` never
  generates a DROP for them (BR14); (2) whether `rm_*` tables accept FG items for paired RM rows (AC19, ADR 0029 item 4
  type CHECKs); (3) the mapping file format and its validation (BR3, AB3); (4) the legacy → item key map (BR15);
  (5) where the moved shared pieces go (issuance channel, stock-condition schemas, `lib/stock-ledger.ts`,
  `MOVEMENT_ENTITY_TYPE`, `DEFAULT_RM_Z_VALUE`, `PAIR_UNIT_LOCKED`).
- Next: ARC (Mikael).

## Rollout notes (S12b)

Constraints for the user, who owns the deploy. They add to the cutover steps in [flow.md §3](flow.md#3-cutover-release-1). `runbook.md` comes with S12c.

1. **API paths (H06).** Every `/inventory/*` legacy API, and the `/master/fg-category` and `/master/rm-category` endpoints, are removed and answer 404. The issuance channel API moved to `/item/issuance/channels`, with the same permission `inventory:issuance-channel:manage`. Move every client of the old paths before the deploy.
2. **Attachments (S3).** A job no longer purges the attachments of deleted legacy documents. Their objects stay in the bucket. No data is lost; the cost is storage only.
3. **Redis.** The worker removes the repeatable jobs of the removed legacy queues at start (`apps/api/src/queues/legacy-repeatable-jobs.cleanup.ts`). It does not remove other jobs left in a removed queue. Drain or delete them before the deploy. Removed queues (`config/queue.ts`, base `24b23a7ad`): `fg-sheet-sync`, `fg-import`, `rm-import`, `fg-issuance-import`, `rm-sheet-sync`, `rm-issuance-import`, `stock-attachment-purge`, `warehouse-transfer-carry`. The test environment adds the prefix `test-`.
4. **Frozen-table readers kept by design.** Three readers of legacy history (Q23), the integration stock document id check, and the warehouse role-change guard (`warehouse.service.ts`) still read frozen legacy tables. S12d decides the last one.
5. **Benchmark scripts removed (Q25).** `bench:large` and the benchmark scripts are gone. `docs/testing/large-data-benchmark.md` is history.

## Open questions

- None. ASSUMPTION A1–A4 go to the start bundle.

exec
/bin/zsh -lc "rg -n 'ID5|ID9|ID10|Intended differences' docs/modules/forecast/rm-items/README.md" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
127:## Intended differences (for the release comparison)
135:| ID5 | A paired RM is planned; PS1 counts the paired FG stock (`count_fg_stock_in_rm_planning`) | No paired RM. An FG item with "Rencanakan Pembelian" is planned itself and counts its own stock. Without the stock flag, `main` planned the paired RM with the RM stock only, so the item recommendation drops by its stock (S12c-2 Q35) | User, 2026-12-07 (D14) |
139:| ID9 | The BOM passes the final forecast of a paired FG to its recipe components | An FG item with "Rencanakan Pembelian" allocates its gross forecast against its stock and then its open PO before its components (BR26a); for example the components of an atomizer bought complete get no need for the months that its stock and open PO cover | User 2026-12-19 (S12c-2 Q35) |
140:| ID10 | The issuance of an FG outside ACTIVE and FAVOURITE adds nothing to the safety of its paired RM | An FG item counts its own issuance in its safety whatever its status (BR24); for example a NEW_LAUNCHING item with 1 issued in the window gets safety 1 / W | User 2026-12-19 (S12c-2 Q37) |

exec
/bin/zsh -lc "sed -n '120,145p' docs/modules/forecast/rm-items/README.md" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
  0 `rm_forecasts`; 464 RM, 0 Others; 5 FG with `count_fg_stock_in_rm_planning`. FG tester codes are `KTL-*`,
  `KTP-*`, `KTB-*` (63); absorb RM are `KA-0.6MM`, `KA-0.4MM`. [Certain]
- Practice: ADR 0029 (same table, second key; readers filter); ADR 0023 (live balance, no month row). [Certain]
- Practice: Parallel Change (expand → migrate → contract), Martin Fowler,
  <https://www.martinfowler.com/bliki/ParallelChange.html>. S3b is expand + migrate on these tables; S12 is the
  contract step. [Certain]

## Intended differences (for the release comparison)

| # | Old (`main`, RM) | New (`staging`, items) | Source |
|---|---|---|---|
| ID1 | Anchor group: KA need = sheets × stock per sheet; member rounding to whole sheets (BR19); group settings | Anchor group removed. KA need = KT need × the KT recipe line, converted by the KA unit conversion. No pack or yield rounding In RM Issuance mode a KA need is 0 when its KT items have no issuance; `main` forced the anchor members to the FG BOM (S12c-1 T7, user 2026-12-18). In RM Issuance mode a KT anchor member follows its own issuance, so its need is 0 while it has none; `main` forced the BOM path (S12c-1 Q32). | User, 2026-12-01, 2026-12-07 |
| ID2 | TESTER = members of a valid anchor group | TESTER = FG items with SKU prefix `KT` and "Rencanakan Pembelian", and RM items with SKU prefix `KA-` | User, 2026-12-07, 2026-12-09 |
| ID3 | Tester safety = group `safety_percentage` | A KT item uses its standard FG item safety | User, 2026-12-07 |
| ID4 | Stock = GOOD month row outside QC; "Di QC" (GOOD + HOLD in QC) covers the need; "Belum SO bulan ini" mark | Stock = one live GOOD total over every live Warehouse, QC included; no "Di QC" column; HOLD does not count; no "Belum SO" mark | User, 2026-12-09 |
| ID5 | A paired RM is planned; PS1 counts the paired FG stock (`count_fg_stock_in_rm_planning`) | No paired RM. An FG item with "Rencanakan Pembelian" is planned itself and counts its own stock. Without the stock flag, `main` planned the paired RM with the RM stock only, so the item recommendation drops by its stock (S12c-2 Q35) | User, 2026-12-07 (D14) |
| ID6 | Recipe lines without a unit (hidden decimals such as 0.003910 KG) | Item recipe lines with a unit, converted by the item unit conversion On a migrated recipe line (S12a) the quantity keeps its decimals; `main` floors each line to whole units, so the BOM need differs by less than one unit per line (S12c-1 T7, user 2026-12-18). | F1, user 2026-12-07 |
| ID7 | Eligible FG in the BOM: ACTIVE and FAVOURITE | ACTIVE FG items (inherits S8 ID2) | S8 |
| ID8 | Several preferred suppliers keep an RM in "All" only | An item has at most one preferred supplier, so the case does not exist | `schema.prisma:4296` |
| ID9 | The BOM passes the final forecast of a paired FG to its recipe components | An FG item with "Rencanakan Pembelian" allocates its gross forecast against its stock and then its open PO before its components (BR26a); for example the components of an atomizer bought complete get no need for the months that its stock and open PO cover | User 2026-12-19 (S12c-2 Q35) |
| ID10 | The issuance of an FG outside ACTIVE and FAVOURITE adds nothing to the safety of its paired RM | An FG item counts its own issuance in its safety whatever its status (BR24); for example a NEW_LAUNCHING item with 1 issued in the window gets safety 1 / W | User 2026-12-19 (S12c-2 Q37) |

`staging` gaps until a later slice (not release differences): Discontinue notes read-only until S9; Open PO = 0 and no Kandidat WO or PO allocation for
items until S4; Prodev supply = 0 until S9. The S3b-1 stop of RM_ENGINE mode (409 `RM_ENGINE_NOT_ON_ITEMS`) ended with S3b-2.

## Rollout

codex
Verdict: REVISE  
Summary: [Likely] The new relations generally require exact value matches, but the ID4 fallback can also explain recommendation differences using any increase in side B stock. The checked slice contains no tests, so I could not assess kept-case coverage.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/scripts/item-gate/intended-relations.ts:346
  evidence: `wholeUnitRelation` accepts side A’s recommendation calculated using `rowB.stock` whenever that stock exceeds `rowA.stock`. It does not establish that the extra stock is QC stock, though the documented ID4 difference concerns QC stock covering the need. This fallback applies to both `whole_unit_floor` and `flagged_item_component`, so an unrelated stock increase can make the relation remove a recommendation GAP.
  fix: Restrict the fallback to cases where the exports identify the additional cover as the documented QC stock, or remove the fallback when that fact is unavailable.

Coverage: Read the requested diff slice; inspected the current `intended-relations.ts`, `export-results.ts`, and `intended.ts`; checked release clarifications Q33–Q37 and forecast RM-items ID5, ID9, and ID10. Reviewed the relation paths for exact matches, SKU keys, month horizons, rounding, and type handling.
Limitations: Did not run tests, as requested. The slice contains no test changes, so I did not inspect a test file. I did not inspect other diff slices or independently verify the plan’s T24 and N14 entries.
```

## Slice 4

```text
Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [what you checked]
Limitations: [what you could not check]

codex
Saya akan membaca slice penuh terlebih dahulu, lalu memeriksa implementasi dan tes yang disentuh. Saya tidak akan mengubah file atau menjalankan tes.
exec
/bin/zsh -lc 'cat /tmp/item-s12c2/review/code-slice-3' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
+    paired_own_stock_recommendation: pairedOwnStockRecommendation,
+    own_issuance_safety: ownIssuanceSafety,
+    category_case_merge: (gap) => categoryCaseMerge(gap),
     own_gross_paired_fg: ownGrossPairedFg,
     allocation_with_paired_stock: allocationWithPairedStock,
     follows_paired_allocation: followsPairedAllocation,
diff --git a/apps/api/scripts/item-gate/intended-s12.json b/apps/api/scripts/item-gate/intended-s12.json
index ecd78fcc9..9e7f5f70d 100644
--- a/apps/api/scripts/item-gate/intended-s12.json
+++ b/apps/api/scripts/item-gate/intended-s12.json
@@ -1,11 +1,16 @@
 {
-  "notes": "Intended differences of S12 (docs/modules/item/release/data.md section 8). ID2 (stock history), ID3 (merged category names), and ID5 (mapping file SKUs) need no row: the export reads stock at the cutover month only, a merged name stays equal, and `compare --mapping` joins renamed SKUs. ID1 uses `count_fg_stock`: it matches only a `changed` difference of `recommendation_quantity` for the SKUs that the side A export lists in `count_fg_stock_skus` (live FGs with count_fg_stock_in_rm_planning on and a live paired RM). ID6 uses `paired_fg`: it matches only the FG SKUs that the side A export lists in `paired_fg_skus` (live rows with raw_materials.paired_fg_id). ID6-BOM adds `self_line_contribution`: a bom_need difference of a paired SKU and month is removed only when side A minus side B equals the self-line quantity times the side A FG Forecast (final_forecast) of that SKU and month, after two-decimal rounding; any other bom_need difference stays a GAP. ID7 (values set by the mapping file) uses `mapping_value` and needs `compare --mapping`: STATUS removes master status PENDING to the mapped value; LEAD_TIME removes a suppliers lead_time whose side B value equals the mapped days (or is empty for `-`); PREFERRED_SUPPLIER removes is_preferred false to true of the named supplier; DROP_SUPPLIER removes the dropped supplier row missing on side B. Only the item and supplier of a mapping row match; the same field of another item stays a GAP.",
+  "notes": "Intended differences of S12 (docs/modules/item/release/data.md section 8). ID2 (stock history) and ID5 (mapping file SKUs) need no row: the export reads stock at the cutover month only, and `compare --mapping` joins renamed SKUs. ID3 (merged category names) uses the relation `category_case_merge`: two spellings of one name (case and spaces) become one item category, so only a category difference that is equal after trim and case fold leaves the report (S12c-2 T24). ID1 uses `count_fg_stock`: it matches only a `changed` difference of `recommendation_quantity` for the SKUs that the side A export lists in `count_fg_stock_skus` (live FGs with count_fg_stock_in_rm_planning on and a live paired RM). ID6 uses `paired_fg`: it matches only the FG SKUs that the side A export lists in `paired_fg_skus` (live rows with raw_materials.paired_fg_id). ID6-BOM adds `self_line_contribution`: a bom_need difference of a paired SKU and month is removed only when side A minus side B equals the self-line quantity times the side A FG Forecast (final_forecast) of that SKU and month, after two-decimal rounding; any other bom_need difference stays a GAP. ID7 (values set by the mapping file) uses `mapping_value` and needs `compare --mapping`: STATUS removes master status PENDING to the mapped value; LEAD_TIME removes a suppliers lead_time whose side B value equals the mapped days (or is empty for `-`); PREFERRED_SUPPLIER removes is_preferred false to true of the named supplier; DROP_SUPPLIER removes the dropped supplier row missing on side B. Only the item and supplier of a mapping row match; the same field of another item stays a GAP.",
   "differences": [
     {
       "id": "ID1",
       "area": "RM planning of a paired FG",
       "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "count_fg_stock": true }
     },
+    {
+      "id": "ID3",
+      "area": "Category of a merged name",
+      "rule": { "group": "master", "field": "category", "kind": "changed", "relation": "category_case_merge" }
+    },
     {
       "id": "ID4",
       "area": "FG status FAVOURITE",
diff --git a/apps/api/scripts/item-gate/intended-slices.json b/apps/api/scripts/item-gate/intended-slices.json
index fb023f560..05e583329 100644
--- a/apps/api/scripts/item-gate/intended-slices.json
+++ b/apps/api/scripts/item-gate/intended-slices.json
@@ -47,6 +47,18 @@
       "note": "Class X1: each side = max(0, total + safety - stock - open PO) with the total rebuilt as in the need rule; both values must equal the rebuilt values." },
     { "id": "forecast/rm-items#ID7", "area": "Eligible FG in the BOM: ACTIVE only", "slice": "forecast/rm-items", "doc_id": "ID7", "no_gap": true,
       "reason": "FAVOURITE becomes ACTIVE in the script (data.md ID4), so the set equals the one of fg-items ID2; T6 found no GAP. No rule." },
+    { "id": "forecast/rm-items#ID5-R", "area": "No paired RM: a paired FG without the stock flag counts its own item stock", "slice": "forecast/rm-items", "doc_id": "ID5",
+      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "paired_fg": true, "relation": "paired_own_stock_recommendation" },
+      "note": "Class R (S12c-2 Q35): totals and safety equal, stock differs; each side = max(0, total + safety - stock - open PO) from the exported fields. A FG with count_fg_stock_in_rm_planning is left to ID1." },
+    { "id": "forecast/rm-items#ID9", "area": "An FG item with Rencanakan Pembelian nets its stock and open PO before its components", "slice": "forecast/rm-items", "doc_id": "ID9",
+      "rule": { "group": "bom_need", "kind": "changed", "relation": "flagged_item_component" },
+      "note": "Class P (S12c-2 Q35, BR26a): A as X1; B = the lines of a paired FG take its gross forecast allocated against its GOOD stock plus its outstanding open PO, each month rounded; the other lines as X1. Both values must equal the rebuilt values." },
+    { "id": "forecast/rm-items#ID9-RECOMMENDATION", "area": "An FG item with Rencanakan Pembelian nets its stock and open PO, recommendation", "slice": "forecast/rm-items", "doc_id": "ID9",
+      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "relation": "flagged_item_component" },
+      "note": "Class P: each side = max(0, total + safety - stock - open PO) with the total rebuilt as in the need rule." },
+    { "id": "forecast/rm-items#ID10", "area": "A paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety", "slice": "forecast/rm-items", "doc_id": "ID10",
+      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "paired_fg": true, "relation": "own_issuance_safety" },
+      "note": "Class S (S12c-2 Q37): B safety - A safety = the side B issuance of the W months before the first month / W (W from the side B settings); totals and stock equal; each recommendation from its fields." },
     { "id": "forecast/rm-items#ID8", "area": "At most one preferred supplier per item", "slice": "forecast/rm-items", "doc_id": "ID8", "no_gap": true,
       "reason": "The case of several preferred suppliers does not exist on side B; the suppliers group is compared and T6 found no GAP. No rule." },
 
diff --git a/apps/api/src/test/scripts/item-gate/export-results-relations.test.ts b/apps/api/src/test/scripts/item-gate/export-results-relations.test.ts
index d9857debb..5a48e3ec4 100644
--- a/apps/api/src/test/scripts/item-gate/export-results-relations.test.ts
+++ b/apps/api/src/test/scripts/item-gate/export-results-relations.test.ts
@@ -3,7 +3,7 @@ import { createGateApiClient } from "../../../../scripts/item-gate/api-client.js
 import { exportResults, type FetchLike } from "../../../../scripts/item-gate/export-results.js";
 
 const ok = (data: unknown, status = 200): Response => new Response(JSON.stringify({ status: "success", data }), { status });
-const month = { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11 };
+const month = { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null, other: 1 };
 
 /** A fake API that serves the Others list apart from the main list, and RM rows with the planning inputs of the slice rules. */
 function fakeApi(rmRow: unknown) {
@@ -13,6 +13,7 @@ function fakeApi(rmRow: unknown) {
         const path = url.pathname.replace(/^\/api\/app/, "");
         if ((init?.method ?? "GET") === "POST") return ok({ jobId: path.includes("/rm/") ? "rm-job" : "fg-job", state: "queued" }, 202);
         if (/^\/forecast\/(rm\/)?run\//.test(path)) return ok({ jobId: "j", state: "completed", progress: {} });
+        if (path === "/forecast/settings") return ok({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3, use_lead_time: false });
         reads.push(`${path}?${url.searchParams.toString()}`);
         const isOthers = url.searchParams.get("is_others") === "true";
         const items = path === "/forecast/rm" ? [rmRow] : [{ sku: isOthers ? "OTHERS-1" : "FG-1", monthly_data: [month] }];
@@ -76,4 +77,19 @@ describe("exportResults: inputs of the slice rules (T8)", () => {
         expect(Object.keys(row)).not.toContain("anchor_base");
         expect(Object.keys(row)).not.toContain("anchor_yield");
     });
+
+    test("T24: the M1 read inputs of each FG month are exported; a missing one is left out", async () => {
+        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
+        const result = await exportResults(client(fetchFake), RUN);
+        expect(result.fg[0]!.monthly[0]).toEqual({
+            month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null,
+        });
+    });
+
+    test("T24: the forecast settings of the build are exported after the runs (mode and safety window)", async () => {
+        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
+        const result = await exportResults(client(fetchFake), RUN);
+        expect(result.settings).toEqual({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3 });
+    });
 });
+
diff --git a/apps/api/src/test/scripts/item-gate/export-results.test.ts b/apps/api/src/test/scripts/item-gate/export-results.test.ts
index 150fbe849..c1edb40fd 100644
--- a/apps/api/src/test/scripts/item-gate/export-results.test.ts
+++ b/apps/api/src/test/scripts/item-gate/export-results.test.ts
@@ -48,6 +48,7 @@ function fakeApi(options: { fgKey?: "sku" | "fg_code"; rmKey?: "sku" | "rm_code"
             if (options.failRun && jobId === `${options.failRun}-job`) return ok({ jobId, state: "failed", progress: {}, error: "boom" });
             return ok(polls[jobId]! < 2 ? { jobId, state: "active", progress: {} } : { jobId, state: "completed", progress: {}, result: {} });
         }
+        if (method === "GET" && path === "/forecast/settings") return ok({ forecast_method: "PERCENTAGE", fg_forecast_active: true, safety_window_months: 4 });
         if (method === "GET" && (path === "/forecast" || path === "/forecast/rm")) {
             const page = Number(url.searchParams.get("page"));
             const isRm = path === "/forecast/rm";
diff --git a/apps/api/src/test/scripts/item-gate/intended-slices.test.ts b/apps/api/src/test/scripts/item-gate/intended-slices.test.ts
index 49dc584e0..8b96319d6 100644
--- a/apps/api/src/test/scripts/item-gate/intended-slices.test.ts
+++ b/apps/api/src/test/scripts/item-gate/intended-slices.test.ts
@@ -4,7 +4,7 @@ import { compareExports, type Gap } from "../../../../scripts/item-gate/compare.
 import { DATA_GROUPS, type AnchorMember, type DataGroup, type DataRow, type OpenPoOutstanding, type RecipeLineRatio } from "../../../../scripts/item-gate/export-data.js";
 import { renderGapReport } from "../../../../scripts/item-gate/gap-report.js";
 import type { GateExport } from "../../../../scripts/item-gate/index.js";
-import type { FgResultRow, RmResultRow } from "../../../../scripts/item-gate/export-results.js";
+import type { FgResultRow, ResultExport, RmResultRow } from "../../../../scripts/item-gate/export-results.js";
 import {
     SLICE_INTENDED_PATH, applyIntended, buildIntendedContext, loadIntendedFiles, parseIntendedEntries, type IntendedDifference,
 } from "../../../../scripts/item-gate/intended.js";
@@ -71,18 +71,18 @@ describe("intended-slices.json completeness", () => {
 
     test("N2: every rule holds a value relation; a SKU-only or group-only rule is refused", async () => {
         const rules = (await readSliceFile()).flatMap((entry) => (entry.rule === undefined ? [] : [entry.rule]));
-        expect(rules.length).toBe(16);
+        expect(rules.length).toBe(20);
         for (const rule of rules) expect(rule.relation).toBeDefined();
     });
 
-    test("one rule per mapped class: X1, X2, X3, X4, X6, Y3, Q32, Z1, KA need (X6 and Y3 once per doc ID they name)", async () => {
+    test("one rule per mapped class: X1, X2, X3, X4, X6, Y3, Q32, Z1, KA need, and the S12c-2 classes P, R, S (X6 and Y3 once per doc ID they name)", async () => {
         const ids = (await readSliceFile()).filter((entry) => entry.rule !== undefined).map((entry) => entry.id).sort();
         expect(ids).toEqual([
-            "forecast/rm-items#ID1-Q32", "forecast/rm-items#ID1-Q32-RECOMMENDATION",
-            "forecast/rm-items#ID1-X6", "forecast/rm-items#ID1-Y3", "forecast/rm-items#ID1-Y3-RECOMMENDATION", "forecast/rm-items#ID2-Y3",
-            "forecast/rm-items#ID3-X6", "forecast/rm-items#ID4-X6", "forecast/rm-items#ID5-X3", "forecast/rm-items#ID6-X1",
-            "forecast/rm-items#ID6-X1-RECOMMENDATION", "forecast/rm-items#ID6-Z1", "item/release#ID7-X2", "item/release#ID7-X2-ANCHOR-NEED",
-            "item/release#ID7-X2-ANCHOR-RECOMMENDATION", "item/release#ID7-X4",
+            "forecast/rm-items#ID1-Q32", "forecast/rm-items#ID1-Q32-RECOMMENDATION", "forecast/rm-items#ID1-X6", "forecast/rm-items#ID1-Y3",
+            "forecast/rm-items#ID1-Y3-RECOMMENDATION", "forecast/rm-items#ID10", "forecast/rm-items#ID2-Y3", "forecast/rm-items#ID3-X6",
+            "forecast/rm-items#ID4-X6", "forecast/rm-items#ID5-R", "forecast/rm-items#ID5-X3", "forecast/rm-items#ID6-X1",
+            "forecast/rm-items#ID6-X1-RECOMMENDATION", "forecast/rm-items#ID6-Z1", "forecast/rm-items#ID9", "forecast/rm-items#ID9-RECOMMENDATION",
+            "item/release#ID7-X2", "item/release#ID7-X2-ANCHOR-NEED", "item/release#ID7-X2-ANCHOR-RECOMMENDATION", "item/release#ID7-X4",

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/src/test/scripts/item-gate/export-results-relations.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { describe, expect, test } from "bun:test";
import { createGateApiClient } from "../../../../scripts/item-gate/api-client.js";
import { exportResults, type FetchLike } from "../../../../scripts/item-gate/export-results.js";

const ok = (data: unknown, status = 200): Response => new Response(JSON.stringify({ status: "success", data }), { status });
const month = { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null, other: 1 };

/** A fake API that serves the Others list apart from the main list, and RM rows with the planning inputs of the slice rules. */
function fakeApi(rmRow: unknown) {
    const reads: string[] = [];
    const fetchFake: FetchLike = async (input, init) => {
        const url = new URL(String(input));
        const path = url.pathname.replace(/^\/api\/app/, "");
        if ((init?.method ?? "GET") === "POST") return ok({ jobId: path.includes("/rm/") ? "rm-job" : "fg-job", state: "queued" }, 202);
        if (/^\/forecast\/(rm\/)?run\//.test(path)) return ok({ jobId: "j", state: "completed", progress: {} });
        if (path === "/forecast/settings") return ok({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3, use_lead_time: false });
        reads.push(`${path}?${url.searchParams.toString()}`);
        const isOthers = url.searchParams.get("is_others") === "true";
        const items = path === "/forecast/rm" ? [rmRow] : [{ sku: isOthers ? "OTHERS-1" : "FG-1", monthly_data: [month] }];
        return ok({ items: url.searchParams.get("page") === "1" ? items : [], total: 1, page: 1, take: 200 });
    };
    return { fetchFake, reads };
}

const RUN = { startMonth: 1, startYear: 2027, horizon: 1, sleep: async () => {} };
const client = (fetchFake: FetchLike) => createGateApiClient({ baseUrl: "http://localhost:3101", token: "t", fetch: fetchFake });

describe("exportResults: inputs of the slice rules (T8)", () => {
    test("reads the Others FG rows through GET /forecast with is_others=true, apart from the FG rows", async () => {
        const { fetchFake, reads } = fakeApi({ sku: "R1", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg.map((row) => row.sku)).toEqual(["FG-1"]);
        expect(result.fg_others?.map((row) => row.sku)).toEqual(["OTHERS-1"]);
        expect(reads.filter((read) => read.startsWith("/forecast?") && read.includes("is_others=true"))).toHaveLength(1);
    });

    test("an anchor member row gives safety stock, the paired FG stock, the member Base, and the yield", async () => {
        const { fetchFake } = fakeApi({
            sku: "KTB-1", current_stock: 12259,
            planning: {
                total_need: 1, recommendation_quantity: 74160, safety_stock: 5938, monthly: [],
                anchor: { paired_fg_stock: 3099, yield_per_anchor_unit: 144, base_recommendation_quantity: 74089 },
            },
        });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.rm[0]).toMatchObject({ sku: "KTB-1", safety_stock: 5938, stock: 3099, anchor_base: 74089, anchor_yield: 144 });
    });

    test("the effective total horizon of the row is exported; a row without it leaves the key out", async () => {
        const withHorizon = fakeApi({ sku: "FO-1", total_need_horizon_effective: 3, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect((await exportResults(client(withHorizon.fetchFake), RUN)).rm[0]).toMatchObject({ total_horizon: 3 });
        const without = fakeApi({ sku: "FO-2", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect(Object.keys((await exportResults(client(without.fetchFake), RUN)).rm[0]!)).not.toContain("total_horizon");
    });

    test("Q32: the anchor stock (current_stock) is reported apart from the paired FG stock", async () => {
        const { fetchFake } = fakeApi({
            sku: "KA-0.4MM", current_stock: 250,
            planning: { total_need: 1, recommendation_quantity: 1, monthly: [], anchor: { paired_fg_stock: 3772.43, yield_per_anchor_unit: null, base_recommendation_quantity: null } },
        });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row).toMatchObject({ anchor_stock: 250, paired_fg_stock: 3772.43 });
    });

    test("Q32: a row without an anchor has no paired FG stock key; a missing current stock leaves anchor_stock out", async () => {
        const { fetchFake } = fakeApi({ sku: "R3", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(Object.keys(row)).not.toContain("paired_fg_stock");
        expect(Object.keys(row)).not.toContain("anchor_stock");
    });

    test("a row without an anchor reads the current stock; a missing planning input is left out, never 0", async () => {
        const { fetchFake } = fakeApi({ sku: "R2", current_stock: 40, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row.stock).toBe(40);
        expect(Object.keys(row)).not.toContain("safety_stock");
        expect(Object.keys(row)).not.toContain("anchor_base");
        expect(Object.keys(row)).not.toContain("anchor_yield");
    });

    test("T24: the M1 read inputs of each FG month are exported; a missing one is left out", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg[0]!.monthly[0]).toEqual({
            month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null,
        });
    });

    test("T24: the forecast settings of the build are exported after the runs (mode and safety window)", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.settings).toEqual({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3 });
    });
});


exec
/bin/zsh -lc "sed -n '1,150p' apps/api/src/test/scripts/item-gate/intended-slices.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { compareExports, type Gap } from "../../../../scripts/item-gate/compare.js";
import { DATA_GROUPS, type AnchorMember, type DataGroup, type DataRow, type OpenPoOutstanding, type RecipeLineRatio } from "../../../../scripts/item-gate/export-data.js";
import { renderGapReport } from "../../../../scripts/item-gate/gap-report.js";
import type { GateExport } from "../../../../scripts/item-gate/index.js";
import type { FgResultRow, ResultExport, RmResultRow } from "../../../../scripts/item-gate/export-results.js";
import {
    SLICE_INTENDED_PATH, applyIntended, buildIntendedContext, loadIntendedFiles, parseIntendedEntries, type IntendedDifference,
} from "../../../../scripts/item-gate/intended.js";

// ---------------------------------------------------------------------------------------------------------------------
// Completeness (T8): one entry for every ID row of every slice doc of N4, and no entry for an ID that no doc holds.
// ---------------------------------------------------------------------------------------------------------------------

const DOC_ROOT = new URL("../../../../../../docs/modules/", import.meta.url);
/** The slice docs of plan note N4, by slice name. Each holds one "Intended differences" table of `| ID<n> | ...` rows. */
const SLICE_DOCS: Record<string, string> = {
    "forecast/fg-items": "forecast/fg-items/README.md",
    "forecast/rm-items": "forecast/rm-items/README.md",
    "forecast/discontinue-items": "forecast/discontinue-items/README.md",
    "prodev/items": "prodev/items/README.md",
    "purchase/po-qc-items": "purchase/po-qc-items/README.md",
    "outlet/items": "outlet/items/README.md",
    "integration/items": "integration/items/README.md",
    "item/release": "item/release/data.md",
};

/** The ID rows of the section whose heading names the intended differences, up to the next `## ` heading. */
function docIds(markdown: string): string[] {
    const lines = markdown.split("\n");
    const start = lines.findIndex((line) => /^## .*Intended differences/i.test(line));
    if (start < 0) throw new Error("no Intended differences section");
    const ids: string[] = [];
    for (const line of lines.slice(start + 1)) {
        if (line.startsWith("## ")) break;
        const match = /^\| (ID\d+) \|/.exec(line);
        if (match) ids.push(match[1]!);
    }
    return ids;
}

const readSliceFile = async () => parseIntendedEntries(await readFile(SLICE_INTENDED_PATH, "utf8"), "intended-slices.json");

describe("intended-slices.json completeness", () => {
    for (const [slice, path] of Object.entries(SLICE_DOCS)) {
        test(`${slice}: holds one entry per ID row of the doc, and no extra ID`, async () => {
            const ids = docIds(await readFile(new URL(path, DOC_ROOT), "utf8"));
            expect(ids.length).toBeGreaterThan(0);
            const entries = (await readSliceFile()).filter((entry) => entry.slice === slice);
            const covered = new Set(entries.map((entry) => entry.doc_id ?? ""));
            expect([...ids].filter((id) => !covered.has(id))).toEqual([]);
            expect([...covered].filter((id) => !ids.includes(id))).toEqual([]);
        });
    }

    test("every entry names a known slice", async () => {
        for (const entry of await readSliceFile()) expect(Object.keys(SLICE_DOCS)).toContain(entry.slice ?? "");
    });

    test("an entry is a rule, a no_gap row with a reason, or covered by the S12 file (and that row exists there)", async () => {
        const s12 = JSON.parse(await readFile(new URL("../../../../scripts/item-gate/intended-s12.json", import.meta.url), "utf8")) as { differences: { id: string }[] };
        const s12Ids = new Set(s12.differences.map((row) => row.id));
        for (const entry of await readSliceFile()) {
            const kinds = [entry.rule !== undefined, entry.no_gap === true, entry.covered_by !== undefined].filter(Boolean);
            expect(kinds).toHaveLength(1);
            if (entry.no_gap === true) expect((entry.reason ?? "").length).toBeGreaterThan(10);
            if (entry.covered_by !== undefined) expect(s12Ids.has(entry.covered_by)).toBe(true);
        }
    });

    test("N2: every rule holds a value relation; a SKU-only or group-only rule is refused", async () => {
        const rules = (await readSliceFile()).flatMap((entry) => (entry.rule === undefined ? [] : [entry.rule]));
        expect(rules.length).toBe(20);
        for (const rule of rules) expect(rule.relation).toBeDefined();
    });

    test("one rule per mapped class: X1, X2, X3, X4, X6, Y3, Q32, Z1, KA need, and the S12c-2 classes P, R, S (X6 and Y3 once per doc ID they name)", async () => {
        const ids = (await readSliceFile()).filter((entry) => entry.rule !== undefined).map((entry) => entry.id).sort();
        expect(ids).toEqual([
            "forecast/rm-items#ID1-Q32", "forecast/rm-items#ID1-Q32-RECOMMENDATION", "forecast/rm-items#ID1-X6", "forecast/rm-items#ID1-Y3",
            "forecast/rm-items#ID1-Y3-RECOMMENDATION", "forecast/rm-items#ID10", "forecast/rm-items#ID2-Y3", "forecast/rm-items#ID3-X6",
            "forecast/rm-items#ID4-X6", "forecast/rm-items#ID5-R", "forecast/rm-items#ID5-X3", "forecast/rm-items#ID6-X1",
            "forecast/rm-items#ID6-X1-RECOMMENDATION", "forecast/rm-items#ID6-Z1", "forecast/rm-items#ID9", "forecast/rm-items#ID9-RECOMMENDATION",
            "item/release#ID7-X2", "item/release#ID7-X2-ANCHOR-NEED", "item/release#ID7-X2-ANCHOR-RECOMMENDATION", "item/release#ID7-X4",
        ]);
    });

    test("the tool loads the slice file by default, next to the S12 file", async () => {
        const ids = (await loadIntendedFiles([])).map((row) => row.id);
        expect(ids).toContain("ID6-BOM");
        expect(ids).toContain("forecast/rm-items#ID6-X1");
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// Rules. Each case runs compare + the intended rules on small exports: the exact difference of its class leaves the
// report; an unrelated difference of the same SKU stays a GAP.
// ---------------------------------------------------------------------------------------------------------------------

const PERIODS = [[2026, 12], [2027, 1], [2027, 2], [2027, 3]] as const;
const months = <T>(values: readonly T[], field: string) => PERIODS.map(([year, month], index) => ({ year, month, [field]: values[index] }));

type FgInput = { sku: string; gross: number[]; final: number[] };
const fgRow = ({ sku, gross, final }: FgInput): FgResultRow => ({
    sku, monthly: PERIODS.map(([year, month], index) => ({ year, month, base_forecast: gross[index]!, gross_forecast: gross[index]!, final_forecast: final[index]! })),
});

type RmInput = {
    sku: string; need: number[]; total: number; recommendation: number; src?: string; safety?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    anchor_stock?: number;
    /** The months the row holds (the item's own horizon); the FG forecast keeps all 4. Default 4. */
    months?: number;
    /** `total_need_horizon_effective` of the API row: the months that the total sums (default: every month of the row). */
    total_horizon?: number;
};
const rmRow = (input: RmInput): RmResultRow => ({
    sku: input.sku, total_need: input.total, recommendation_quantity: input.recommendation,
    monthly: PERIODS.slice(0, input.months ?? PERIODS.length).map(([year, month], index) => ({ year, month, effective_need: input.need[index]! })),
    ...(input.src ? { src_type: "RM" as const, src_id: input.src } : {}),
    ...(input.safety !== undefined ? { safety_stock: input.safety } : {}),
    ...(input.stock !== undefined ? { stock: input.stock } : {}),
    ...(input.anchor_base !== undefined ? { anchor_base: input.anchor_base } : {}),
    ...(input.anchor_yield !== undefined ? { anchor_yield: input.anchor_yield } : {}),
    ...(input.anchor_stock !== undefined ? { anchor_stock: input.anchor_stock } : {}),
    ...(input.total_horizon !== undefined ? { total_horizon: input.total_horizon } : {}),
});

const emptyGroups = (): Record<DataGroup, DataRow[]> => Object.fromEntries(DATA_GROUPS.map((group) => [group, []])) as unknown as Record<DataGroup, DataRow[]>;
type Parts = {
    data?: Partial<Record<DataGroup, DataRow[]>>; fg?: FgResultRow[]; fgOthers?: FgResultRow[]; rm?: RmResultRow[]; paired?: string[]; anchors?: AnchorMember[]; openPo?: OpenPoOutstanding[];
    ratios?: RecipeLineRatio[]; countFgStock?: string[]; settings?: ResultExport["settings"];
};
const makeExport = (side: "A" | "B", parts: Parts = {}): GateExport => ({
    side, data: { ...emptyGroups(), ...parts.data },
    ...(parts.openPo ? { open_po_outstanding: parts.openPo } : {}),
    ...(parts.ratios ? { recipe_line_ratios: parts.ratios } : {}),
    ...(side === "A" ? { paired_fg_skus: parts.paired ?? [] } : {}),
    ...(side === "A" && parts.anchors ? { anchor_members: parts.anchors } : {}),
    ...(side === "A" && parts.countFgStock ? { count_fg_stock_skus: parts.countFgStock } : {}),
    results: { fg: parts.fg ?? [], rm: parts.rm ?? [], ...(parts.fgOthers ? { fg_others: parts.fgOthers } : {}), ...(parts.settings ? { settings: parts.settings } : {}) },
});

let intendedRows: IntendedDifference[];
const rows = async () => (intendedRows ??= await loadIntendedFiles([]));
/** The whole path of `compare`: GAPs of the two exports, then the default intended files with the context of the exports. */
async function remaining(a: GateExport, b: GateExport): Promise<Gap[]> {
    return applyIntended(compareExports(a, b), await rows(), buildIntendedContext(a, b)).gaps;
}
const view = (gaps: Gap[]) => gaps.map((gap) => `${gap.group}|${gap.sku}|${gap.period ?? "-"}|${gap.field}|${gap.a}->${gap.b}`);

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.js";

export type { FetchLike } from "./api-client.js";

/**
 * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
 * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
 */
export type FgMonth = {
    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
};
export type FgResultRow = { sku: string; monthly: FgMonth[] };
export type RmMonth = { month: number; year: number; effective_need: number };
/**
 * `rm_slug` is the slug of the side A API row. Side A resolves it to the RM id (`src_type` RM, `src_id`), so an RM without
 * a barcode joins its `id:<uuid>` mapping row. The compare step never compares these three fields.
 */
export type RmResultRow = {
    sku: string; total_need: number | null; recommendation_quantity: number | null; monthly: RmMonth[];
    rm_slug?: string; src_type?: "RM"; src_id?: string | null;
    /**
     * Inputs of the value relations of the slice rules (T8), read from the same API row. `safety_stock`: planning safety stock;
     * `stock`: the paired FG stock of an anchor member (side A) or the current stock; `anchor_base` and `anchor_yield`: the
     * member Base before the whole-sheet rounding and the pieces per sheet (side A, anchor group members only).
     */
    safety_stock?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    /**
     * Q32: `anchor_stock` is the own stock of the row (`current_stock`: the KA stock, 250 in the dev analysis) and `paired_fg_stock`
     * is the stock of the paired FGs in sheets (3,772.43 there). `stock` keeps its meaning for the relations (the paired FG stock when it exists).
     */
    anchor_stock?: number; paired_fg_stock?: number;
    /** `total_need_horizon_effective` of the API row: the first months of the monthly list that `total_need` sums. Absent in an export made before T9 rerun 6. */
    total_horizon?: number;
};
/** `skipped_fg_forecast_mode`: the build refused the RM run because FG Forecast mode is active (code RM_RUN_FG_FORECAST_ACTIVE). */
export type RunState = "completed" | "skipped_fg_forecast_mode";
/** The run states are absent from an export made before Q1. */
export type ResultExport = {
    fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
    /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
    fg_others?: FgResultRow[];
    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
    settings?: ForecastSettingsFacts;
};
export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };

/** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";

export type ResultOptions = {
    startMonth: number;
    startYear: number;
    horizon: number;
    take?: number;
    /** Wait between two polls, in milliseconds. */
    pollMs?: number;
    maxPolls?: number;
    /** Page cap of each list read (default 1000 pages, 200,000 rows at the default take). */
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
};

type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "failed"; error?: string };
type Page<T> = { items: T[]; total: number };

// Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
type RawRmRow = {
    sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
    total_need_horizon_effective?: number;
    planning?: {
        total_need?: number; recommendation_quantity?: number; safety_stock?: number; monthly?: Array<{ month: number; year: number; effective_need: number }>;
        anchor?: { paired_fg_stock?: number | null; yield_per_anchor_unit?: number | null; base_recommendation_quantity?: number | null } | null;
    };
};

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** The optional fields of an RM row that the slice rules read. A field the API row lacks is left out, never read as 0. */
function relationInputs(row: RawRmRow): Pick<RmResultRow, "safety_stock" | "stock" | "anchor_base" | "anchor_yield" | "anchor_stock" | "paired_fg_stock" | "total_horizon"> {
    const anchor = row.planning?.anchor;
    const stock = finite(anchor?.paired_fg_stock) ? anchor.paired_fg_stock : row.current_stock;
    return {
        ...(finite(row.planning?.safety_stock) ? { safety_stock: row.planning.safety_stock } : {}),
        ...(finite(stock) ? { stock } : {}),
        ...(finite(row.current_stock) ? { anchor_stock: row.current_stock } : {}),
        ...(finite(row.total_need_horizon_effective) ? { total_horizon: row.total_need_horizon_effective } : {}),
        ...(finite(anchor?.paired_fg_stock) ? { paired_fg_stock: anchor.paired_fg_stock } : {}),
        ...(finite(anchor?.base_recommendation_quantity) ? { anchor_base: anchor.base_recommendation_quantity } : {}),
        ...(finite(anchor?.yield_per_anchor_unit) ? { anchor_yield: anchor.yield_per_anchor_unit } : {}),
    };
}

const DEFAULT_TAKE = 200;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_MAX_POLLS = 900;
const DEFAULT_MAX_PAGES = 1_000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts one run through the build's API and waits for its status. Throws on `failed` or when the poll limit ends. */
async function runAndWait(client: GateApiClient, label: "FG" | "RM", runPath: string, body: unknown, options: ResultOptions): Promise<void> {
    const sleep = options.sleep ?? defaultSleep;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const started = await client.post<RunStatus>(runPath, body);
    for (let poll = 0; poll < maxPolls; poll += 1) {
        const status = await client.get<RunStatus>(`${runPath}/${encodeURIComponent(started.jobId)}`);
        if (status.state === "completed") return;
        if (status.state === "failed") throw new Error(`Run ${label} gagal: ${status.error ?? "tanpa pesan"}`);
        await sleep(options.pollMs ?? DEFAULT_POLL_MS);
    }
    throw new Error(`Run ${label} tidak selesai setelah ${maxPolls} kali cek`);
}

function toFgResult(row: RawFgRow): FgResultRow {
    return {
        sku: skuOf(row),
        monthly: (row.monthly_data ?? []).map((entry) => ({
            month: entry.month as number, year: entry.year as number,
            base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
            ...m1ReadInputs(entry),
        })),
    };
}

/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
    return {
        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
    };
}

/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
}

/** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await client.get<Page<T>>(path, { ...query, page, take });
        rows.push(...result.items);
        if (result.items.length === 0 || rows.length >= result.total) return rows;

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
type RmFacts = { months: number; firstPeriod?: string; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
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

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    return {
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
    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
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

exec
/bin/zsh -lc "sed -n '301,460p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    const coverA = (stock: number): number => Math.max(0, totalA + rowA.safety! - stock - (facts.openPoA?.get(gap.sku) ?? 0));
    const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
    // ID4 (rm-items): side A covers the need with its QC stock ("Di QC") apart from its stock; side B counts the QC stock in its one live GOOD total.
    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
    const aObeys = equals(gap.a, coverA(rowA.stock)) || (rowB.stock > rowA.stock && equals(gap.a, coverA(rowB.stock)));
    return aObeys && equals(gap.b, recommendationB);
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

/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO). Null when a field is missing. */
function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0));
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
    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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

exec
/bin/zsh -lc "sed -n '461,620p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '620,780p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

codex
Slice dan relasi utama sudah terbaca. Saya sedang mencocokkan logika netting, input M1, serta skenario uji yang harus mempertahankan GAP.
exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
    }
    throw new Error(`Daftar ${path} tidak selesai setelah ${maxPages} halaman`);
}

const bySku = <T extends { sku: string }>(rows: T[]): T[] => rows.sort((left, right) => (left.sku < right.sku ? -1 : left.sku > right.sku ? 1 : 0));

/** A NULL code (an RM without a barcode) reads as the empty SKU, as side A data does; a missing key still throws. */
function skuOf(row: { sku?: string | null; fg_code?: string | null; rm_code?: string | null }): string {
    const sku = row.sku ?? row.fg_code ?? row.rm_code;
    if (sku === undefined && row.sku === undefined && row.fg_code === undefined && row.rm_code === undefined) {
        throw new Error("Baris forecast tanpa sku, fg_code, atau rm_code");
    }
    return sku ?? "";
}

/**
 * Result part of the gate (BR20, user D1): starts the FG run and the RM run through the API of one clone build,
 * waits for each, then reads FG Forecast (`GET /forecast`) and BOM need plus RM Recommendation (`GET /forecast/rm`).
 * The runs are the only writes of the tool; they change only the clone.
 */
export async function exportResults(client: GateApiClient, options: ResultOptions): Promise<ResultExport> {
    const take = options.take ?? DEFAULT_TAKE;
    const period = { start_month: options.startMonth, start_year: options.startYear, horizon: options.horizon };

    await runAndWait(client, "FG", "/forecast/run", period, options);
    let rmRun: RunState = "completed";
    try {
        await runAndWait(client, "RM", "/forecast/rm/run", period, options);
    } catch (error) {
        // Only this refusal of the RM run is skipped; the build then serves the RM planning of the active FG mode.
        if (!(error instanceof GateApiError && error.status === 409 && error.code === RM_RUN_FG_FORECAST_ACTIVE)) throw error;
        rmRun = "skipped_fg_forecast_mode";
    }

    const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
    const fgRows = await readAllPages<RawFgRow>(client, "/forecast", period, take, maxPages);
    const othersRows = await readAllPages<RawFgRow>(client, "/forecast", { ...period, is_others: "true" }, take, maxPages);
    const rmRows = await readAllPages<RawRmRow>(client, "/forecast/rm", period, take, maxPages);
    const settings = settingsFacts(await client.get<Partial<Record<keyof ForecastSettingsFacts, unknown>>>("/forecast/settings"));

    return {
        fg_run: "completed", rm_run: rmRun,
        fg: bySku(fgRows.map(toFgResult)),
        fg_others: bySku(othersRows.map(toFgResult)),
        ...(settings ? { settings } : {}),
        rm: bySku(rmRows.map((row) => ({
            sku: skuOf(row),
            ...(typeof row.rm_slug === "string" && row.rm_slug !== "" ? { rm_slug: row.rm_slug } : {}),
            ...relationInputs(row),
            total_need: row.planning?.total_need ?? row.total_need ?? null,
            recommendation_quantity: row.planning?.recommendation_quantity ?? row.recommendation_quantity ?? null,
            monthly: (row.planning?.monthly ?? []).map((entry) => ({ month: entry.month, year: entry.year, effective_need: entry.effective_need })),
        }))),
    };
}

exec
/bin/zsh -lc "rg -n 'T24|ID9|ID10|ID5-R|category_case_merge|unrelated|GAP' apps/api/src/test/scripts/item-gate/intended-slices.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
82:            "forecast/rm-items#ID1-Y3-RECOMMENDATION", "forecast/rm-items#ID10", "forecast/rm-items#ID2-Y3", "forecast/rm-items#ID3-X6",
83:            "forecast/rm-items#ID4-X6", "forecast/rm-items#ID5-R", "forecast/rm-items#ID5-X3", "forecast/rm-items#ID6-X1",
84:            "forecast/rm-items#ID6-X1-RECOMMENDATION", "forecast/rm-items#ID6-Z1", "forecast/rm-items#ID9", "forecast/rm-items#ID9-RECOMMENDATION",
98:// report; an unrelated difference of the same SKU stays a GAP.
146:/** The whole path of `compare`: GAPs of the two exports, then the default intended files with the context of the exports. */
179:        // The recommendation rebuilds from the exported total of the row, so a wrong total keeps its recommendation GAP, too.
205:    test("the recommendation nets the open PO of an RM with no FG (side A names it by RM id); a wrong netted value stays a GAP", async () => {
214:    test("an unrelated difference of the same SKU stays a GAP", async () => {
228:    // The raw line quantity differs between the sides (a recipe_lines GAP of its own): this group looks at the need and recommendation GAPs only.
276:    test("without the exported ratio the raw quantity is used, so the converted line stays a GAP", async () => {
281:    test("a wrong B value stays a GAP even with a ratio", async () => {
352:    test("keeps the GAPs when the size of a line FG is missing or the side A value ignores the size", async () => {
368:    test("keeps another B value, a SKU that is not paired, and an unrelated field of the paired SKU", async () => {
462:    test("an unrelated need difference of the same SKU stays a GAP", async () => {
571:    test("keeps a side B quantity other than 1, a SKU that is not an anchor member, and an unrelated field of the line", async () => {
658:// S12c-2 T24 (plan note N14): rules for the production clone classes Q35, Q37.
674:describe("P: a component of an FG item with Rencanakan Pembelian nets the stock and open PO (rm-items ID9, BR26a)", () => {
735:describe("S: a paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety (rm-items ID10, BR24)", () => {

exec
/bin/zsh -lc "sed -n '650,800p' apps/api/src/test/scripts/item-gate/intended-slices.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
        const wrongTotal = b({ total: 19, recommendation: 13.25 });
        expect(view(await remaining(a(), wrongTotal))).toContain("bom_need|KA-1|-|total_need|19.25->19");
        const recommendation = b({ recommendation: 13 });
        expect(view(await remaining(a(), recommendation))).toEqual(["rm_recommendation|KA-1|-|recommendation_quantity|16.25->13"]);
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// S12c-2 T24 (plan note N14): rules for the production clone classes Q35, Q37.
// ---------------------------------------------------------------------------------------------------------------------

const GOOD = (sku: string, qty: string): DataRow => ({ sku, location_id: "wh-1", condition: "GOOD", qty, src_type: "FG", src_id: null });

describe("ID3: one item category per name, case folded (item/release data.md ID3)", () => {
    const rmMaster = (category: string): DataRow => ({ sku: "MB-1", type: "RM", name: "BOTOL", category, unit: "PCS", status: null, is_others: false, deleted: false, src_type: "RM", src_id: "id-MB-1" });
    const a = () => makeExport("A", { data: { master: [rmMaster("BOTOL")] } });
    test("removes a category that differs only in case and spaces", async () => {
        expect(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster(" Botol ")] }) }))).toEqual([]);
    });
    test("keeps a category with another name", async () => {
        expect(view(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster("Kaca")] }) })))).toEqual(["master|MB-1|-|category|BOTOL->Kaca"]);
    });
});

describe("P: a component of an FG item with Rencanakan Pembelian nets the stock and open PO (rm-items ID9, BR26a)", () => {
    // AT-1 is paired on side A, so side B plans it itself (plan_purchase, BR6). Gross 300 a month, GOOD stock 100, open PO 1000.
    // Side A: final = gross allocated against the stock = 200, 300, 300, 300; BOX-1 need = final + 43 of FG-9.
    // Side B: the BOM allocates the gross against stock + open PO (1100) = 0, 0, 0, 100; BOX-1 need = 43, 43, 43, 143.
    const gross = [300, 300, 300, 300];
    const fgs = () => [fgRow({ sku: "AT-1", gross, final: [200, 300, 300, 300] }), fgRow({ sku: "FG-9", gross: [43, 43, 43, 43], final: [43, 43, 43, 43] })];
    const data = { master: [FG_ACTIVE("AT-1"), FG_ACTIVE("FG-9")], stock: [GOOD("AT-1", "100.00")], recipe_lines: [LINE("AT-1", "BOX-1", "1"), LINE("FG-9", "BOX-1", "1")] };
    const openPo: OpenPoOutstanding[] = [{ sku: "AT-1", quantity: "1000" }];
    const a = () => makeExport("A", {
        paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
        rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1272, safety: 0, stock: 0 })],
    });
    const b = (need = [43, 43, 43, 143], po: OpenPoOutstanding[] | undefined = openPo) => makeExport("B", {
        data: twin(data), fg: fgs(), ...(po ? { openPo: po } : {}),
        rm: [rmRow({ sku: "BOX-1", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: need.reduce((sum, value) => sum + value, 0), safety: 0, stock: 0 })],
    });
    test("removes the need, the total, and the recommendation that the stock and open PO netting gives", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a month that the netting does not give", async () => {
        expect(view(await remaining(a(), b([43, 43, 44, 143])))).toContain("bom_need|BOX-1|2027-02|effective_need|343->44");
    });
    test("ID4: side A covers the need with its QC stock apart; side B counts it in the stock, so A recommendation uses the side B stock", async () => {
        const aQc = makeExport("A", {
            paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
            rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1072, safety: 0, stock: 0 })],
        });
        const bQc = makeExport("B", {
            data: twin(data), fg: fgs(), openPo,
            rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 72, safety: 0, stock: 200 })],
        });
        expect(await remaining(aQc, bQc)).toEqual([]);
        const wrong = makeExport("B", { data: twin(data), fg: fgs(), openPo, rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 80, safety: 0, stock: 200 })] });
        expect(view(await remaining(aQc, wrong))).toEqual(["rm_recommendation|BOX-1|-|recommendation_quantity|1072->80"]);
    });
    test("keeps the rows when side B exports no open PO (the netting cannot be rebuilt)", async () => {
        expect(view(await remaining(a(), b(undefined, [])))).toContain("bom_need|BOX-1|2026-12|effective_need|243->43");
    });
});

describe("R: a paired FG without the stock flag counts its own item stock (rm-items ID5)", () => {
    const a = () => makeExport("A", { paired: ["AT-2"], openPo: [], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [10, 10, 10, 10], total: 40, recommendation: 45, safety: 5, stock: 0 })] });
    const b = (recommendation = 15, safety = 5) => makeExport("B", { openPo: [], rm: [rmRow({ sku: "AT-2", need: [10, 10, 10, 10], total: 40, recommendation, safety, stock: 30 })] });
    test("removes max(0, total + safety - stock - open PO) on each side", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a recommendation that the own stock does not explain", async () => {
        expect(view(await remaining(a(), b(20)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->20"]);
    });
    test("X3 with R: side B plans the item's own gross (total 182) and counts its stock (275)", async () => {
        const fg = fgRow({ sku: "AT-2", gross: [91, 91, 91, 91], final: [0, 0, 0, 0] });
        const a3 = makeExport("A", { paired: ["AT-2"], openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [0, 0, 0, 0], total: 0, recommendation: 43, safety: 43, stock: 0, total_horizon: 2 })] });
        const b3 = (recommendation: number) => makeExport("B", { openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", need: [91, 91, 91, 91], total: 182, recommendation, safety: 43, stock: 275, total_horizon: 2 })] });
        expect(view(await remaining(a3, b3(0))).filter((row) => row.startsWith("rm_recommendation"))).toEqual([]);
        expect(view(await remaining(a3, b3(5))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|43->5"]);
    });
    test("keeps the row when the safety differs too", async () => {
        expect(view(await remaining(a(), b(16, 6)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->16"]);
    });
});

describe("S: a paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety (rm-items ID10, BR24)", () => {
    const master: DataRow = { ...FG_ACTIVE("NL-1"), status: "NEW_LAUNCHING" };
    const issuance: DataRow[] = ([[2026, 9, "0"], [2026, 10, "1"], [2026, 11, "0"]] as const).map(([year, month, qty]) => ({ sku: "NL-1", channel: "ONLINE", year, month, qty, src_type: "FG", src_id: null }));
    const settings = { forecast_method: "MODEL", fg_forecast_active: false, safety_window_months: 3 };
    const a = (status = master) => makeExport("A", { paired: ["NL-1"], openPo: [], data: { master: [status], issuance }, settings, rm: [rmRow({ sku: "NL-1", src: "id-NL-1", need: [0, 0, 0, 0], total: 0, recommendation: 0, safety: 0, stock: 0 })] });
    const b = (safety = 1 / 3, status = master) => makeExport("B", { openPo: [], data: twin({ master: [status], issuance }), settings, rm: [rmRow({ sku: "NL-1", need: [0, 0, 0, 0], total: 0, recommendation: safety, safety, stock: 0 })] });
    test("removes a safety that grows by the own issuance of the window / W", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a safety that the own issuance does not explain", async () => {
        expect(view(await remaining(a(), b(2 / 3)))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.67"]);
    });
    test("keeps the row of an ACTIVE FG (main counts its issuance too)", async () => {
        expect(view(await remaining(a(FG_ACTIVE("NL-1")), b(1 / 3, FG_ACTIVE("NL-1"))))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.33"]);
    });
});

describe("X1 with the MODEL M1 read in FG Forecast mode (rm-items ID6)", () => {
    // M1 read = max(0, final - base x (ratio + add ratio) / 100) = 64.17 - 37.33 x 71.88% = 37.34; round 37 x 1.5 = 55.5. Side A floors: 55.
    const m1 = { model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: 21.88 };
    const fg = (): FgResultRow => ({
        sku: "FG-1", monthly: PERIODS.map(([year, month], index) => ({
            year, month, base_forecast: index === 0 ? 37.33 : 10, gross_forecast: index === 0 ? 64.17 : 10, final_forecast: index === 0 ? 64.17 : 10,
            ...(index === 0 ? m1 : { model_used: "MODEL", is_actionable: true, safety_stock_ratio: null, add_ss_ratio: null }),
        })),
    });
    const settings = { forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 4 };
    const data = (stock: DataRow[] = []) => ({ master: [FG_ACTIVE("FG-1")], stock, recipe_lines: [LINE("FG-1", "FO-1", "1.5")] });
    const a = (stock: DataRow[] = []) => makeExport("A", { data: data(stock), settings, fg: [fg()], openPo: [], rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [55, 15, 15, 15], total: 100, recommendation: 100, safety: 0, stock: 0 })] });
    const b = (m1Need = 55.5, stock: DataRow[] = []) => makeExport("B", {
        data: twin(data(stock)), settings, fg: [fg()], openPo: [],
        rm: [rmRow({ sku: "FO-1", need: [m1Need, 15, 15, 15], total: m1Need + 45, recommendation: m1Need + 45, safety: 0, stock: 0 })],
    });
    test("removes the M1 floor difference that the M1 read gives", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps an M1 need that the M1 read does not give", async () => {
        expect(view(await remaining(a(), b(56)))).toContain("bom_need|FO-1|2026-12|effective_need|55->56");
    });
    test("keeps the rows when the FG holds stock (the exported final is after the stock allocation)", async () => {
        const stock = [GOOD("FG-1", "5.00")];
        expect(view(await remaining(a(stock), b(55.5, stock)))).toContain("bom_need|FO-1|2026-12|effective_need|55->55.5");
    });
});

exec
/bin/zsh -lc "rg -n -A12 -B3 'ID5|ID9|ID10|Q33|Q34|Q35|Q36|Q37|Intended differences' docs/modules/item/release/README.md docs/modules/forecast/rm-items/README.md" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
docs/modules/forecast/rm-items/README.md-124-  <https://www.martinfowler.com/bliki/ParallelChange.html>. S3b is expand + migrate on these tables; S12 is the
docs/modules/forecast/rm-items/README.md-125-  contract step. [Certain]
docs/modules/forecast/rm-items/README.md-126-
docs/modules/forecast/rm-items/README.md:127:## Intended differences (for the release comparison)
docs/modules/forecast/rm-items/README.md-128-
docs/modules/forecast/rm-items/README.md-129-| # | Old (`main`, RM) | New (`staging`, items) | Source |
docs/modules/forecast/rm-items/README.md-130-|---|---|---|---|
docs/modules/forecast/rm-items/README.md-131-| ID1 | Anchor group: KA need = sheets × stock per sheet; member rounding to whole sheets (BR19); group settings | Anchor group removed. KA need = KT need × the KT recipe line, converted by the KA unit conversion. No pack or yield rounding In RM Issuance mode a KA need is 0 when its KT items have no issuance; `main` forced the anchor members to the FG BOM (S12c-1 T7, user 2026-12-18). In RM Issuance mode a KT anchor member follows its own issuance, so its need is 0 while it has none; `main` forced the BOM path (S12c-1 Q32). | User, 2026-12-01, 2026-12-07 |
docs/modules/forecast/rm-items/README.md-132-| ID2 | TESTER = members of a valid anchor group | TESTER = FG items with SKU prefix `KT` and "Rencanakan Pembelian", and RM items with SKU prefix `KA-` | User, 2026-12-07, 2026-12-09 |
docs/modules/forecast/rm-items/README.md-133-| ID3 | Tester safety = group `safety_percentage` | A KT item uses its standard FG item safety | User, 2026-12-07 |
docs/modules/forecast/rm-items/README.md-134-| ID4 | Stock = GOOD month row outside QC; "Di QC" (GOOD + HOLD in QC) covers the need; "Belum SO bulan ini" mark | Stock = one live GOOD total over every live Warehouse, QC included; no "Di QC" column; HOLD does not count; no "Belum SO" mark | User, 2026-12-09 |
docs/modules/forecast/rm-items/README.md:135:| ID5 | A paired RM is planned; PS1 counts the paired FG stock (`count_fg_stock_in_rm_planning`) | No paired RM. An FG item with "Rencanakan Pembelian" is planned itself and counts its own stock. Without the stock flag, `main` planned the paired RM with the RM stock only, so the item recommendation drops by its stock (S12c-2 Q35) | User, 2026-12-07 (D14) |
docs/modules/forecast/rm-items/README.md-136-| ID6 | Recipe lines without a unit (hidden decimals such as 0.003910 KG) | Item recipe lines with a unit, converted by the item unit conversion On a migrated recipe line (S12a) the quantity keeps its decimals; `main` floors each line to whole units, so the BOM need differs by less than one unit per line (S12c-1 T7, user 2026-12-18). | F1, user 2026-12-07 |
docs/modules/forecast/rm-items/README.md-137-| ID7 | Eligible FG in the BOM: ACTIVE and FAVOURITE | ACTIVE FG items (inherits S8 ID2) | S8 |
docs/modules/forecast/rm-items/README.md-138-| ID8 | Several preferred suppliers keep an RM in "All" only | An item has at most one preferred supplier, so the case does not exist | `schema.prisma:4296` |
docs/modules/forecast/rm-items/README.md:139:| ID9 | The BOM passes the final forecast of a paired FG to its recipe components | An FG item with "Rencanakan Pembelian" allocates its gross forecast against its stock and then its open PO before its components (BR26a); for example the components of an atomizer bought complete get no need for the months that its stock and open PO cover | User 2026-12-19 (S12c-2 Q35) |
docs/modules/forecast/rm-items/README.md:140:| ID10 | The issuance of an FG outside ACTIVE and FAVOURITE adds nothing to the safety of its paired RM | An FG item counts its own issuance in its safety whatever its status (BR24); for example a NEW_LAUNCHING item with 1 issued in the window gets safety 1 / W | User 2026-12-19 (S12c-2 Q37) |
docs/modules/forecast/rm-items/README.md-141-
docs/modules/forecast/rm-items/README.md-142-`staging` gaps until a later slice (not release differences): Discontinue notes read-only until S9; Open PO = 0 and no Kandidat WO or PO allocation for
docs/modules/forecast/rm-items/README.md-143-items until S4; Prodev supply = 0 until S9. The S3b-1 stop of RM_ENGINE mode (409 `RM_ENGINE_NOT_ON_ITEMS`) ended with S3b-2.
docs/modules/forecast/rm-items/README.md-144-
docs/modules/forecast/rm-items/README.md-145-## Rollout
docs/modules/forecast/rm-items/README.md-146-
docs/modules/forecast/rm-items/README.md-147-- At the release, every active RM_GROUP sign-off on production becomes STALE (BR14). Planners sign the open units
docs/modules/forecast/rm-items/README.md-148-  again. The user owns the planner notice.
docs/modules/forecast/rm-items/README.md-149-- S3b-2: drain the RM run queue (`RM_FORECAST_RUN`) before deploy. A job in flight holds old RM ids.
docs/modules/forecast/rm-items/README.md-150-- The S12 migration script fills `item_id` on every table of BR2 by the map RM barcode = SKU.
docs/modules/forecast/rm-items/README.md-151-
docs/modules/forecast/rm-items/README.md-152-## Business rules
--
docs/modules/item/release/README.md-2-
docs/modules/item/release/README.md-3-# Item S12 — migration, FG and RM removal, release
docs/modules/item/release/README.md-4-
docs/modules/item/release/README.md:5:Status: S12a implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-17-item-s12a.md); branch `feature/item-s12-release`, tier Full): `item:migrate` and `item:gate` (BR1–BR13, BR20, BR21). S12b implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12b.md); [plan](../../../plans/2026-12-18-item-s12b-removal.md), branch `feature/item-s12b-removal`; BR14–BR16, BR18, BR19). S12c-1 implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12c1.md); [plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md), PR #1012): the gate reads the intended differences of every earlier slice, 0 GAP on development clones in both modes ([gap analysis](gap-analysis.md)), and the [runbook](runbook.md) is written. S12c-2 implemented, QA pending ([rehearsal](rehearsal.md); [plan](../../../plans/2026-12-19-item-s12c2-rehearsal.md)): read-only dumps of the three production deployments, 0 GAP in both forecast modes on each after the decisions Q33–Q37 and the gate rules of T24. S12d designed.
docs/modules/item/release/README.md-6-Owner modules: script `apps/api/scripts/` (planned), every module that still reads FG or RM
docs/modules/item/release/README.md-7-Base path: none (no new endpoint expected)
docs/modules/item/release/README.md-8-Plans: [S12a](../../../plans/2026-12-17-item-s12a-migration-script.md) (approved 2026-12-17); S12b–S12d plans follow after S12a merges. Slice list: [slices-todo.md → S12](../slices-todo.md#s12--contract-and-release)
docs/modules/item/release/README.md-9-
docs/modules/item/release/README.md-10-## Purpose
docs/modules/item/release/README.md-11-
docs/modules/item/release/README.md-12-S12 is the last item slice. It moves the production data of the old FG and RM masters to items, removes the FG and
docs/modules/item/release/README.md-13-RM code, and ends with the `staging` → `main` release. After S12, every module uses items only.
docs/modules/item/release/README.md-14-
docs/modules/item/release/README.md-15-## Problem and impact
docs/modules/item/release/README.md-16-
docs/modules/item/release/README.md-17-- **Problem.** Production (`main`) has no item slice (D5). Every module on `staging` reads only rows with an `item_id`
--
docs/modules/item/release/README.md-291-- Q32 (S12c-1 T9): In RM Issuance mode a KT anchor member has need 0 on items (own issuance 0), while `main` forced the
docs/modules/item/release/README.md-292-  BOM path? → A: Intended (production runs the FG Forecast mode); the runbook notes that a switch to RM Issuance mode
docs/modules/item/release/README.md-293-  gives KT need 0 until KT issuance exists (user). Applied: rm-items ID1, plan T8f, runbook.
docs/modules/item/release/README.md:294:- Q33 (S12c-2 T6): The production server holds three deployments (`mandalika`, `flamboyan`, `performance`) on the same
docs/modules/item/release/README.md-295-  `main` build. Which ones does the rehearsal cover? → A: All three, one at a time, in that order; each gets its own dump,
docs/modules/item/release/README.md-296-  dry run, mapping file, apply, and gate run; release 1 may be decided per deployment (user 2026-12-19). Applied: plan
docs/modules/item/release/README.md-297-  S12c-2 N13.
docs/modules/item/release/README.md:298:- Q34 (S12c-2 T13, `mandalika` dry run, 17 blockers): (a) 8 `SKU_COLLISION` rows (`A10M-CHA`, `A10M-GOR`, `A10M-HOL`,
docs/modules/item/release/README.md-299-  `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`, `PB15-HS`): the RM is the same product as the FG? → A: Yes, an FG
docs/modules/item/release/README.md-300-  that is also used as RM (user). The mapping file cannot create a pair. The rehearsal pairs them on both clones with
docs/modules/item/release/README.md-301-  the `main` endpoint `POST /inventory/fg/:slug/paired-rm` (mode `EXISTING`) before the migrations (plan N8 choice 2);
docs/modules/item/release/README.md-302-  the runbook adds the step "pair these 8 SKUs in the old system before the window". (b) 2 `SKU_MISSING`: the RM
docs/modules/item/release/README.md-303-  "FRAGRANCE OIL LADY BOSS" in Trash → `FO-LAD-OLD`; "KERTAS 2ML FEELING GOOD EXTRAIT DE PARFUM" → `PB2E-FEE-JJX`.
docs/modules/item/release/README.md-304-  (c) 3 `SUPPLIER_NO_PREFERRED`: each item has one supplier; it becomes the preferred supplier. (d) 4
docs/modules/item/release/README.md-305-  `SUPPLIER_LEAD_TIME_INVALID` (lead time 0): empty (`-`); the planner sets it later in the item master (user 2026-12-19).
docs/modules/item/release/README.md:306:- Q35 (S12c-2 T14, `mandalika` gate): (P) production mode, 74 GAP on the components of FG items with "Rencanakan
docs/modules/item/release/README.md:307:  Pembelian" (the 8 new pairs of Q34, GS15-B5, GS15-W): items allocate the gross forecast against the stock and then the
docs/modules/item/release/README.md-308-  open PO before the need goes to the components (rm-items BR26a, `recipe-bom.item.shared.ts:240`); `main` passes the final
docs/modules/item/release/README.md-309-  forecast. (R) RM Issuance mode, 3 GAP (`A10M-HOL-EX`, `A10M-UNS`, `GS15-B`): a paired FG without
docs/modules/item/release/README.md:310:  `count_fg_stock_in_rm_planning` counts its own item stock (rm-items ID5); `main` planned the paired RM with stock 0.
docs/modules/item/release/README.md-311-  Intended? → A: Both intended; the gate gets one value rule per class (user 2026-12-19). Applied: plan S12c-2 T15.
docs/modules/item/release/README.md:312:- Q36 (S12c-2 T13, `performance` dry run, 8 `SKU_COLLISION`: `GB-3ML`, `KT-PP`, `MB100XJ-HM`, `MB100XJ-PM`, `MBC-XJ100M`,
docs/modules/item/release/README.md:313:  `PP-01`, `SP100XJ`, `SPRG-FP100`; each FG recipe is its own RM × 1): → A: Pair them as in Q34 (one item per SKU). Three
docs/modules/item/release/README.md-314-  differ in unit (`GB-3ML` FG ML / RM CC, `KT-PP` and `PP-01` FG PCS / RM CC): set PCS on both sides first, because `main`
docs/modules/item/release/README.md-315-  refuses a pair with two units (`pair-invariant.shared.ts:32`) (user 2026-12-19). The rehearsal runs the same unit SQL on
docs/modules/item/release/README.md-316-  both clones, then the `main` pair endpoint; the runbook adds "set the unit, then pair" before the window.
docs/modules/item/release/README.md:317:- Q37 (S12c-2 T14, `performance` gate): (O) `GB-3ML`: the FG is Others and its paired RM is not; the item takes Others
docs/modules/item/release/README.md-318-  from the FG, so its safety is the usage average × `safety_percentage` 0 = 0 (recommendation 1670.67 on `main`, 1245 on
docs/modules/item/release/README.md-319-  items). → A: Data fix: bottles and bought materials are not Others; remove the Others flag of every paired FG whose RM
docs/modules/item/release/README.md-320-  is not Others in `performance` (17 FG) before the window (user 2026-12-19). No gate rule. The `mandalika` pairs of this
docs/modules/item/release/README.md-321-  shape (73, mostly KT testers) stay as they are (Q28) and give no GAP. (S) `PP60ABS-URB`: a paired FG in NEW_LAUNCHING;
docs/modules/item/release/README.md-322-  items count the item's own issuance whatever its status (rm-items BR24), `main` skips the issuance of an FG outside
docs/modules/item/release/README.md-323-  ACTIVE and FAVOURITE (safety 0 → 0.33). → A: Intended; the gate gets a value rule (user 2026-12-19). Also decided
docs/modules/item/release/README.md-324-  without a new question: `master.category` case merge is data.md ID3 (Q8), and the BOM need rows with MODEL M1 are
docs/modules/item/release/README.md-325-  rm-items ID6 (X1); both get a gate rule. Applied: plan S12c-2 T15.
docs/modules/item/release/README.md-326-- ASSUMPTION A1: A soft-deleted FG or RM becomes an item in Trash (BR1), so its history rows keep an owner. The
docs/modules/item/release/README.md-327-  start bundle shows it.
docs/modules/item/release/README.md-328-- ASSUMPTION A2: The cutover month is the month of the cutover time; the location id of `fg_stocks`/`rm_stocks` maps to
docs/modules/item/release/README.md-329-  the same Warehouse or outlet id in item stock. The start bundle shows it.

codex
Verdict: APPROVED  
Summary: [Likely] Relasi P, R, S, ID3, dan pembacaan input M1 mencocokkan fakta ekspor dengan nilai GAP. Kasus yang tidak dapat dibangun ulang tetap menjadi GAP.

Findings:
- Tidak ada.

Coverage: Slice penuh; implementasi relasi, ekspor hasil, parsing aturan; tes untuk ID3, P, R, S, dan input M1; baris dokumentasi ID5, ID9, ID10, Q33–Q37.
Limitations: Tidak menjalankan tes, sesuai instruksi. Tidak memeriksa lima slice diff lainnya.
```

## Slice 5

```text
Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [what you checked]
Limitations: [what you could not check]

codex
Saya akan membaca slice penuh, lalu memeriksa implementasi dan tes yang disentuh tanpa menjalankan tes atau menulis ke repositori.
exec
/bin/zsh -lc 'cat /tmp/item-s12c2/review/code-slice-4' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
         ]);
     });
 
@@ -129,7 +129,7 @@ const rmRow = (input: RmInput): RmResultRow => ({
 const emptyGroups = (): Record<DataGroup, DataRow[]> => Object.fromEntries(DATA_GROUPS.map((group) => [group, []])) as unknown as Record<DataGroup, DataRow[]>;
 type Parts = {
     data?: Partial<Record<DataGroup, DataRow[]>>; fg?: FgResultRow[]; fgOthers?: FgResultRow[]; rm?: RmResultRow[]; paired?: string[]; anchors?: AnchorMember[]; openPo?: OpenPoOutstanding[];
-    ratios?: RecipeLineRatio[];
+    ratios?: RecipeLineRatio[]; countFgStock?: string[]; settings?: ResultExport["settings"];
 };
 const makeExport = (side: "A" | "B", parts: Parts = {}): GateExport => ({
     side, data: { ...emptyGroups(), ...parts.data },
@@ -137,7 +137,8 @@ const makeExport = (side: "A" | "B", parts: Parts = {}): GateExport => ({
     ...(parts.ratios ? { recipe_line_ratios: parts.ratios } : {}),
     ...(side === "A" ? { paired_fg_skus: parts.paired ?? [] } : {}),
     ...(side === "A" && parts.anchors ? { anchor_members: parts.anchors } : {}),
-    results: { fg: parts.fg ?? [], rm: parts.rm ?? [], ...(parts.fgOthers ? { fg_others: parts.fgOthers } : {}) },
+    ...(side === "A" && parts.countFgStock ? { count_fg_stock_skus: parts.countFgStock } : {}),
+    results: { fg: parts.fg ?? [], rm: parts.rm ?? [], ...(parts.fgOthers ? { fg_others: parts.fgOthers } : {}), ...(parts.settings ? { settings: parts.settings } : {}) },
 });
 
 let intendedRows: IntendedDifference[];
@@ -652,3 +653,126 @@ describe("KA need from member stock (item/release data.md ID7, rm-items ID3)", (
         expect(view(await remaining(a(), recommendation))).toEqual(["rm_recommendation|KA-1|-|recommendation_quantity|16.25->13"]);
     });
 });
+
+// ---------------------------------------------------------------------------------------------------------------------
+// S12c-2 T24 (plan note N14): rules for the production clone classes Q35, Q37.
+// ---------------------------------------------------------------------------------------------------------------------
+
+const GOOD = (sku: string, qty: string): DataRow => ({ sku, location_id: "wh-1", condition: "GOOD", qty, src_type: "FG", src_id: null });
+
+describe("ID3: one item category per name, case folded (item/release data.md ID3)", () => {
+    const rmMaster = (category: string): DataRow => ({ sku: "MB-1", type: "RM", name: "BOTOL", category, unit: "PCS", status: null, is_others: false, deleted: false, src_type: "RM", src_id: "id-MB-1" });
+    const a = () => makeExport("A", { data: { master: [rmMaster("BOTOL")] } });
+    test("removes a category that differs only in case and spaces", async () => {
+        expect(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster(" Botol ")] }) }))).toEqual([]);
+    });
+    test("keeps a category with another name", async () => {
+        expect(view(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster("Kaca")] }) })))).toEqual(["master|MB-1|-|category|BOTOL->Kaca"]);
+    });
+});
+
+describe("P: a component of an FG item with Rencanakan Pembelian nets the stock and open PO (rm-items ID9, BR26a)", () => {
+    // AT-1 is paired on side A, so side B plans it itself (plan_purchase, BR6). Gross 300 a month, GOOD stock 100, open PO 1000.
+    // Side A: final = gross allocated against the stock = 200, 300, 300, 300; BOX-1 need = final + 43 of FG-9.
+    // Side B: the BOM allocates the gross against stock + open PO (1100) = 0, 0, 0, 100; BOX-1 need = 43, 43, 43, 143.
+    const gross = [300, 300, 300, 300];
+    const fgs = () => [fgRow({ sku: "AT-1", gross, final: [200, 300, 300, 300] }), fgRow({ sku: "FG-9", gross: [43, 43, 43, 43], final: [43, 43, 43, 43] })];
+    const data = { master: [FG_ACTIVE("AT-1"), FG_ACTIVE("FG-9")], stock: [GOOD("AT-1", "100.00")], recipe_lines: [LINE("AT-1", "BOX-1", "1"), LINE("FG-9", "BOX-1", "1")] };
+    const openPo: OpenPoOutstanding[] = [{ sku: "AT-1", quantity: "1000" }];
+    const a = () => makeExport("A", {
+        paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
+        rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1272, safety: 0, stock: 0 })],
+    });
+    const b = (need = [43, 43, 43, 143], po: OpenPoOutstanding[] | undefined = openPo) => makeExport("B", {
+        data: twin(data), fg: fgs(), ...(po ? { openPo: po } : {}),
+        rm: [rmRow({ sku: "BOX-1", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: need.reduce((sum, value) => sum + value, 0), safety: 0, stock: 0 })],
+    });
+    test("removes the need, the total, and the recommendation that the stock and open PO netting gives", async () => {
+        expect(await remaining(a(), b())).toEqual([]);
+    });
+    test("keeps a month that the netting does not give", async () => {
+        expect(view(await remaining(a(), b([43, 43, 44, 143])))).toContain("bom_need|BOX-1|2027-02|effective_need|343->44");
+    });
+    test("ID4: side A covers the need with its QC stock apart; side B counts it in the stock, so A recommendation uses the side B stock", async () => {
+        const aQc = makeExport("A", {
+            paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
+            rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1072, safety: 0, stock: 0 })],
+        });
+        const bQc = makeExport("B", {
+            data: twin(data), fg: fgs(), openPo,
+            rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 72, safety: 0, stock: 200 })],
+        });
+        expect(await remaining(aQc, bQc)).toEqual([]);
+        const wrong = makeExport("B", { data: twin(data), fg: fgs(), openPo, rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 80, safety: 0, stock: 200 })] });
+        expect(view(await remaining(aQc, wrong))).toEqual(["rm_recommendation|BOX-1|-|recommendation_quantity|1072->80"]);
+    });
+    test("keeps the rows when side B exports no open PO (the netting cannot be rebuilt)", async () => {
+        expect(view(await remaining(a(), b(undefined, [])))).toContain("bom_need|BOX-1|2026-12|effective_need|243->43");
+    });
+});
+
+describe("R: a paired FG without the stock flag counts its own item stock (rm-items ID5)", () => {
+    const a = () => makeExport("A", { paired: ["AT-2"], openPo: [], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [10, 10, 10, 10], total: 40, recommendation: 45, safety: 5, stock: 0 })] });
+    const b = (recommendation = 15, safety = 5) => makeExport("B", { openPo: [], rm: [rmRow({ sku: "AT-2", need: [10, 10, 10, 10], total: 40, recommendation, safety, stock: 30 })] });
+    test("removes max(0, total + safety - stock - open PO) on each side", async () => {
+        expect(await remaining(a(), b())).toEqual([]);
+    });
+    test("keeps a recommendation that the own stock does not explain", async () => {
+        expect(view(await remaining(a(), b(20)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->20"]);
+    });
+    test("X3 with R: side B plans the item's own gross (total 182) and counts its stock (275)", async () => {
+        const fg = fgRow({ sku: "AT-2", gross: [91, 91, 91, 91], final: [0, 0, 0, 0] });
+        const a3 = makeExport("A", { paired: ["AT-2"], openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [0, 0, 0, 0], total: 0, recommendation: 43, safety: 43, stock: 0, total_horizon: 2 })] });
+        const b3 = (recommendation: number) => makeExport("B", { openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", need: [91, 91, 91, 91], total: 182, recommendation, safety: 43, stock: 275, total_horizon: 2 })] });
+        expect(view(await remaining(a3, b3(0))).filter((row) => row.startsWith("rm_recommendation"))).toEqual([]);
+        expect(view(await remaining(a3, b3(5))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|43->5"]);
+    });
+    test("keeps the row when the safety differs too", async () => {
+        expect(view(await remaining(a(), b(16, 6)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->16"]);
+    });
+});
+
+describe("S: a paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety (rm-items ID10, BR24)", () => {
+    const master: DataRow = { ...FG_ACTIVE("NL-1"), status: "NEW_LAUNCHING" };
+    const issuance: DataRow[] = ([[2026, 9, "0"], [2026, 10, "1"], [2026, 11, "0"]] as const).map(([year, month, qty]) => ({ sku: "NL-1", channel: "ONLINE", year, month, qty, src_type: "FG", src_id: null }));
+    const settings = { forecast_method: "MODEL", fg_forecast_active: false, safety_window_months: 3 };
+    const a = (status = master) => makeExport("A", { paired: ["NL-1"], openPo: [], data: { master: [status], issuance }, settings, rm: [rmRow({ sku: "NL-1", src: "id-NL-1", need: [0, 0, 0, 0], total: 0, recommendation: 0, safety: 0, stock: 0 })] });
+    const b = (safety = 1 / 3, status = master) => makeExport("B", { openPo: [], data: twin({ master: [status], issuance }), settings, rm: [rmRow({ sku: "NL-1", need: [0, 0, 0, 0], total: 0, recommendation: safety, safety, stock: 0 })] });
+    test("removes a safety that grows by the own issuance of the window / W", async () => {
+        expect(await remaining(a(), b())).toEqual([]);
+    });
+    test("keeps a safety that the own issuance does not explain", async () => {
+        expect(view(await remaining(a(), b(2 / 3)))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.67"]);
+    });
+    test("keeps the row of an ACTIVE FG (main counts its issuance too)", async () => {
+        expect(view(await remaining(a(FG_ACTIVE("NL-1")), b(1 / 3, FG_ACTIVE("NL-1"))))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.33"]);
+    });
+});
+
+describe("X1 with the MODEL M1 read in FG Forecast mode (rm-items ID6)", () => {
+    // M1 read = max(0, final - base x (ratio + add ratio) / 100) = 64.17 - 37.33 x 71.88% = 37.34; round 37 x 1.5 = 55.5. Side A floors: 55.
+    const m1 = { model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: 21.88 };
+    const fg = (): FgResultRow => ({
+        sku: "FG-1", monthly: PERIODS.map(([year, month], index) => ({
+            year, month, base_forecast: index === 0 ? 37.33 : 10, gross_forecast: index === 0 ? 64.17 : 10, final_forecast: index === 0 ? 64.17 : 10,
+            ...(index === 0 ? m1 : { model_used: "MODEL", is_actionable: true, safety_stock_ratio: null, add_ss_ratio: null }),
+        })),
+    });
+    const settings = { forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 4 };
+    const data = (stock: DataRow[] = []) => ({ master: [FG_ACTIVE("FG-1")], stock, recipe_lines: [LINE("FG-1", "FO-1", "1.5")] });
+    const a = (stock: DataRow[] = []) => makeExport("A", { data: data(stock), settings, fg: [fg()], openPo: [], rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [55, 15, 15, 15], total: 100, recommendation: 100, safety: 0, stock: 0 })] });
+    const b = (m1Need = 55.5, stock: DataRow[] = []) => makeExport("B", {
+        data: twin(data(stock)), settings, fg: [fg()], openPo: [],
+        rm: [rmRow({ sku: "FO-1", need: [m1Need, 15, 15, 15], total: m1Need + 45, recommendation: m1Need + 45, safety: 0, stock: 0 })],
+    });
+    test("removes the M1 floor difference that the M1 read gives", async () => {
+        expect(await remaining(a(), b())).toEqual([]);

exec
/bin/zsh -lc 'wc -l /tmp/item-s12c2/review/code-slice-4 && tail -n 150 /tmp/item-s12c2/review/code-slice-4' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
     140 /tmp/item-s12c2/review/code-slice-4
         ]);
     });
 
@@ -129,7 +129,7 @@ const rmRow = (input: RmInput): RmResultRow => ({
 const emptyGroups = (): Record<DataGroup, DataRow[]> => Object.fromEntries(DATA_GROUPS.map((group) => [group, []])) as unknown as Record<DataGroup, DataRow[]>;
 type Parts = {
     data?: Partial<Record<DataGroup, DataRow[]>>; fg?: FgResultRow[]; fgOthers?: FgResultRow[]; rm?: RmResultRow[]; paired?: string[]; anchors?: AnchorMember[]; openPo?: OpenPoOutstanding[];
-    ratios?: RecipeLineRatio[];
+    ratios?: RecipeLineRatio[]; countFgStock?: string[]; settings?: ResultExport["settings"];
 };
 const makeExport = (side: "A" | "B", parts: Parts = {}): GateExport => ({
     side, data: { ...emptyGroups(), ...parts.data },
@@ -137,7 +137,8 @@ const makeExport = (side: "A" | "B", parts: Parts = {}): GateExport => ({
     ...(parts.ratios ? { recipe_line_ratios: parts.ratios } : {}),
     ...(side === "A" ? { paired_fg_skus: parts.paired ?? [] } : {}),
     ...(side === "A" && parts.anchors ? { anchor_members: parts.anchors } : {}),
-    results: { fg: parts.fg ?? [], rm: parts.rm ?? [], ...(parts.fgOthers ? { fg_others: parts.fgOthers } : {}) },
+    ...(side === "A" && parts.countFgStock ? { count_fg_stock_skus: parts.countFgStock } : {}),
+    results: { fg: parts.fg ?? [], rm: parts.rm ?? [], ...(parts.fgOthers ? { fg_others: parts.fgOthers } : {}), ...(parts.settings ? { settings: parts.settings } : {}) },
 });
 
 let intendedRows: IntendedDifference[];
@@ -652,3 +653,126 @@ describe("KA need from member stock (item/release data.md ID7, rm-items ID3)", (
         expect(view(await remaining(a(), recommendation))).toEqual(["rm_recommendation|KA-1|-|recommendation_quantity|16.25->13"]);
     });
 });
+
+// ---------------------------------------------------------------------------------------------------------------------
+// S12c-2 T24 (plan note N14): rules for the production clone classes Q35, Q37.
+// ---------------------------------------------------------------------------------------------------------------------
+
+const GOOD = (sku: string, qty: string): DataRow => ({ sku, location_id: "wh-1", condition: "GOOD", qty, src_type: "FG", src_id: null });
+
+describe("ID3: one item category per name, case folded (item/release data.md ID3)", () => {
+    const rmMaster = (category: string): DataRow => ({ sku: "MB-1", type: "RM", name: "BOTOL", category, unit: "PCS", status: null, is_others: false, deleted: false, src_type: "RM", src_id: "id-MB-1" });
+    const a = () => makeExport("A", { data: { master: [rmMaster("BOTOL")] } });
+    test("removes a category that differs only in case and spaces", async () => {
+        expect(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster(" Botol ")] }) }))).toEqual([]);
+    });
+    test("keeps a category with another name", async () => {
+        expect(view(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster("Kaca")] }) })))).toEqual(["master|MB-1|-|category|BOTOL->Kaca"]);
+    });
+});
+
+describe("P: a component of an FG item with Rencanakan Pembelian nets the stock and open PO (rm-items ID9, BR26a)", () => {
+    // AT-1 is paired on side A, so side B plans it itself (plan_purchase, BR6). Gross 300 a month, GOOD stock 100, open PO 1000.
+    // Side A: final = gross allocated against the stock = 200, 300, 300, 300; BOX-1 need = final + 43 of FG-9.
+    // Side B: the BOM allocates the gross against stock + open PO (1100) = 0, 0, 0, 100; BOX-1 need = 43, 43, 43, 143.
+    const gross = [300, 300, 300, 300];
+    const fgs = () => [fgRow({ sku: "AT-1", gross, final: [200, 300, 300, 300] }), fgRow({ sku: "FG-9", gross: [43, 43, 43, 43], final: [43, 43, 43, 43] })];
+    const data = { master: [FG_ACTIVE("AT-1"), FG_ACTIVE("FG-9")], stock: [GOOD("AT-1", "100.00")], recipe_lines: [LINE("AT-1", "BOX-1", "1"), LINE("FG-9", "BOX-1", "1")] };
+    const openPo: OpenPoOutstanding[] = [{ sku: "AT-1", quantity: "1000" }];
+    const a = () => makeExport("A", {
+        paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
+        rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1272, safety: 0, stock: 0 })],
+    });
+    const b = (need = [43, 43, 43, 143], po: OpenPoOutstanding[] | undefined = openPo) => makeExport("B", {
+        data: twin(data), fg: fgs(), ...(po ? { openPo: po } : {}),
+        rm: [rmRow({ sku: "BOX-1", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: need.reduce((sum, value) => sum + value, 0), safety: 0, stock: 0 })],
+    });
+    test("removes the need, the total, and the recommendation that the stock and open PO netting gives", async () => {
+        expect(await remaining(a(), b())).toEqual([]);
+    });
+    test("keeps a month that the netting does not give", async () => {
+        expect(view(await remaining(a(), b([43, 43, 44, 143])))).toContain("bom_need|BOX-1|2027-02|effective_need|343->44");
+    });
+    test("ID4: side A covers the need with its QC stock apart; side B counts it in the stock, so A recommendation uses the side B stock", async () => {
+        const aQc = makeExport("A", {
+            paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
+            rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1072, safety: 0, stock: 0 })],
+        });
+        const bQc = makeExport("B", {
+            data: twin(data), fg: fgs(), openPo,
+            rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 72, safety: 0, stock: 200 })],
+        });
+        expect(await remaining(aQc, bQc)).toEqual([]);
+        const wrong = makeExport("B", { data: twin(data), fg: fgs(), openPo, rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 80, safety: 0, stock: 200 })] });
+        expect(view(await remaining(aQc, wrong))).toEqual(["rm_recommendation|BOX-1|-|recommendation_quantity|1072->80"]);
+    });
+    test("keeps the rows when side B exports no open PO (the netting cannot be rebuilt)", async () => {
+        expect(view(await remaining(a(), b(undefined, [])))).toContain("bom_need|BOX-1|2026-12|effective_need|243->43");
+    });
+});
+
+describe("R: a paired FG without the stock flag counts its own item stock (rm-items ID5)", () => {
+    const a = () => makeExport("A", { paired: ["AT-2"], openPo: [], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [10, 10, 10, 10], total: 40, recommendation: 45, safety: 5, stock: 0 })] });
+    const b = (recommendation = 15, safety = 5) => makeExport("B", { openPo: [], rm: [rmRow({ sku: "AT-2", need: [10, 10, 10, 10], total: 40, recommendation, safety, stock: 30 })] });
+    test("removes max(0, total + safety - stock - open PO) on each side", async () => {
+        expect(await remaining(a(), b())).toEqual([]);
+    });
+    test("keeps a recommendation that the own stock does not explain", async () => {
+        expect(view(await remaining(a(), b(20)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->20"]);
+    });
+    test("X3 with R: side B plans the item's own gross (total 182) and counts its stock (275)", async () => {
+        const fg = fgRow({ sku: "AT-2", gross: [91, 91, 91, 91], final: [0, 0, 0, 0] });
+        const a3 = makeExport("A", { paired: ["AT-2"], openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [0, 0, 0, 0], total: 0, recommendation: 43, safety: 43, stock: 0, total_horizon: 2 })] });
+        const b3 = (recommendation: number) => makeExport("B", { openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", need: [91, 91, 91, 91], total: 182, recommendation, safety: 43, stock: 275, total_horizon: 2 })] });
+        expect(view(await remaining(a3, b3(0))).filter((row) => row.startsWith("rm_recommendation"))).toEqual([]);
+        expect(view(await remaining(a3, b3(5))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|43->5"]);
+    });
+    test("keeps the row when the safety differs too", async () => {
+        expect(view(await remaining(a(), b(16, 6)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->16"]);
+    });
+});
+
+describe("S: a paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety (rm-items ID10, BR24)", () => {
+    const master: DataRow = { ...FG_ACTIVE("NL-1"), status: "NEW_LAUNCHING" };
+    const issuance: DataRow[] = ([[2026, 9, "0"], [2026, 10, "1"], [2026, 11, "0"]] as const).map(([year, month, qty]) => ({ sku: "NL-1", channel: "ONLINE", year, month, qty, src_type: "FG", src_id: null }));
+    const settings = { forecast_method: "MODEL", fg_forecast_active: false, safety_window_months: 3 };
+    const a = (status = master) => makeExport("A", { paired: ["NL-1"], openPo: [], data: { master: [status], issuance }, settings, rm: [rmRow({ sku: "NL-1", src: "id-NL-1", need: [0, 0, 0, 0], total: 0, recommendation: 0, safety: 0, stock: 0 })] });
+    const b = (safety = 1 / 3, status = master) => makeExport("B", { openPo: [], data: twin({ master: [status], issuance }), settings, rm: [rmRow({ sku: "NL-1", need: [0, 0, 0, 0], total: 0, recommendation: safety, safety, stock: 0 })] });
+    test("removes a safety that grows by the own issuance of the window / W", async () => {
+        expect(await remaining(a(), b())).toEqual([]);
+    });
+    test("keeps a safety that the own issuance does not explain", async () => {
+        expect(view(await remaining(a(), b(2 / 3)))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.67"]);
+    });
+    test("keeps the row of an ACTIVE FG (main counts its issuance too)", async () => {
+        expect(view(await remaining(a(FG_ACTIVE("NL-1")), b(1 / 3, FG_ACTIVE("NL-1"))))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.33"]);
+    });
+});
+
+describe("X1 with the MODEL M1 read in FG Forecast mode (rm-items ID6)", () => {
+    // M1 read = max(0, final - base x (ratio + add ratio) / 100) = 64.17 - 37.33 x 71.88% = 37.34; round 37 x 1.5 = 55.5. Side A floors: 55.
+    const m1 = { model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: 21.88 };
+    const fg = (): FgResultRow => ({
+        sku: "FG-1", monthly: PERIODS.map(([year, month], index) => ({
+            year, month, base_forecast: index === 0 ? 37.33 : 10, gross_forecast: index === 0 ? 64.17 : 10, final_forecast: index === 0 ? 64.17 : 10,
+            ...(index === 0 ? m1 : { model_used: "MODEL", is_actionable: true, safety_stock_ratio: null, add_ss_ratio: null }),
+        })),
+    });
+    const settings = { forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 4 };
+    const data = (stock: DataRow[] = []) => ({ master: [FG_ACTIVE("FG-1")], stock, recipe_lines: [LINE("FG-1", "FO-1", "1.5")] });
+    const a = (stock: DataRow[] = []) => makeExport("A", { data: data(stock), settings, fg: [fg()], openPo: [], rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [55, 15, 15, 15], total: 100, recommendation: 100, safety: 0, stock: 0 })] });
+    const b = (m1Need = 55.5, stock: DataRow[] = []) => makeExport("B", {
+        data: twin(data(stock)), settings, fg: [fg()], openPo: [],
+        rm: [rmRow({ sku: "FO-1", need: [m1Need, 15, 15, 15], total: m1Need + 45, recommendation: m1Need + 45, safety: 0, stock: 0 })],
+    });
+    test("removes the M1 floor difference that the M1 read gives", async () => {
+        expect(await remaining(a(), b())).toEqual([]);

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
type RmFacts = { months: number; firstPeriod?: string; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    return {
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
    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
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

exec
/bin/zsh -lc "sed -n '301,450p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    const coverA = (stock: number): number => Math.max(0, totalA + rowA.safety! - stock - (facts.openPoA?.get(gap.sku) ?? 0));
    const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
    // ID4 (rm-items): side A covers the need with its QC stock ("Di QC") apart from its stock; side B counts the QC stock in its one live GOOD total.
    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
    const aObeys = equals(gap.a, coverA(rowA.stock)) || (rowB.stock > rowA.stock && equals(gap.a, coverA(rowB.stock)));
    return aObeys && equals(gap.b, recommendationB);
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

/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO). Null when a field is missing. */
function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0));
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
    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.js";

export type { FetchLike } from "./api-client.js";

/**
 * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
 * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
 */
export type FgMonth = {
    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
};
export type FgResultRow = { sku: string; monthly: FgMonth[] };
export type RmMonth = { month: number; year: number; effective_need: number };
/**
 * `rm_slug` is the slug of the side A API row. Side A resolves it to the RM id (`src_type` RM, `src_id`), so an RM without
 * a barcode joins its `id:<uuid>` mapping row. The compare step never compares these three fields.
 */
export type RmResultRow = {
    sku: string; total_need: number | null; recommendation_quantity: number | null; monthly: RmMonth[];
    rm_slug?: string; src_type?: "RM"; src_id?: string | null;
    /**
     * Inputs of the value relations of the slice rules (T8), read from the same API row. `safety_stock`: planning safety stock;
     * `stock`: the paired FG stock of an anchor member (side A) or the current stock; `anchor_base` and `anchor_yield`: the
     * member Base before the whole-sheet rounding and the pieces per sheet (side A, anchor group members only).
     */
    safety_stock?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    /**
     * Q32: `anchor_stock` is the own stock of the row (`current_stock`: the KA stock, 250 in the dev analysis) and `paired_fg_stock`
     * is the stock of the paired FGs in sheets (3,772.43 there). `stock` keeps its meaning for the relations (the paired FG stock when it exists).
     */
    anchor_stock?: number; paired_fg_stock?: number;
    /** `total_need_horizon_effective` of the API row: the first months of the monthly list that `total_need` sums. Absent in an export made before T9 rerun 6. */
    total_horizon?: number;
};
/** `skipped_fg_forecast_mode`: the build refused the RM run because FG Forecast mode is active (code RM_RUN_FG_FORECAST_ACTIVE). */
export type RunState = "completed" | "skipped_fg_forecast_mode";
/** The run states are absent from an export made before Q1. */
export type ResultExport = {
    fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
    /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
    fg_others?: FgResultRow[];
    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
    settings?: ForecastSettingsFacts;
};
export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };

/** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";

export type ResultOptions = {
    startMonth: number;
    startYear: number;
    horizon: number;
    take?: number;
    /** Wait between two polls, in milliseconds. */
    pollMs?: number;
    maxPolls?: number;
    /** Page cap of each list read (default 1000 pages, 200,000 rows at the default take). */
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
};

type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "failed"; error?: string };
type Page<T> = { items: T[]; total: number };

// Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
type RawRmRow = {
    sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
    total_need_horizon_effective?: number;
    planning?: {
        total_need?: number; recommendation_quantity?: number; safety_stock?: number; monthly?: Array<{ month: number; year: number; effective_need: number }>;
        anchor?: { paired_fg_stock?: number | null; yield_per_anchor_unit?: number | null; base_recommendation_quantity?: number | null } | null;
    };
};

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** The optional fields of an RM row that the slice rules read. A field the API row lacks is left out, never read as 0. */
function relationInputs(row: RawRmRow): Pick<RmResultRow, "safety_stock" | "stock" | "anchor_base" | "anchor_yield" | "anchor_stock" | "paired_fg_stock" | "total_horizon"> {
    const anchor = row.planning?.anchor;
    const stock = finite(anchor?.paired_fg_stock) ? anchor.paired_fg_stock : row.current_stock;
    return {
        ...(finite(row.planning?.safety_stock) ? { safety_stock: row.planning.safety_stock } : {}),
        ...(finite(stock) ? { stock } : {}),
        ...(finite(row.current_stock) ? { anchor_stock: row.current_stock } : {}),
        ...(finite(row.total_need_horizon_effective) ? { total_horizon: row.total_need_horizon_effective } : {}),
        ...(finite(anchor?.paired_fg_stock) ? { paired_fg_stock: anchor.paired_fg_stock } : {}),
        ...(finite(anchor?.base_recommendation_quantity) ? { anchor_base: anchor.base_recommendation_quantity } : {}),
        ...(finite(anchor?.yield_per_anchor_unit) ? { anchor_yield: anchor.yield_per_anchor_unit } : {}),
    };
}

const DEFAULT_TAKE = 200;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_MAX_POLLS = 900;
const DEFAULT_MAX_PAGES = 1_000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts one run through the build's API and waits for its status. Throws on `failed` or when the poll limit ends. */
async function runAndWait(client: GateApiClient, label: "FG" | "RM", runPath: string, body: unknown, options: ResultOptions): Promise<void> {
    const sleep = options.sleep ?? defaultSleep;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const started = await client.post<RunStatus>(runPath, body);
    for (let poll = 0; poll < maxPolls; poll += 1) {
        const status = await client.get<RunStatus>(`${runPath}/${encodeURIComponent(started.jobId)}`);
        if (status.state === "completed") return;
        if (status.state === "failed") throw new Error(`Run ${label} gagal: ${status.error ?? "tanpa pesan"}`);
        await sleep(options.pollMs ?? DEFAULT_POLL_MS);
    }
    throw new Error(`Run ${label} tidak selesai setelah ${maxPolls} kali cek`);
}

function toFgResult(row: RawFgRow): FgResultRow {
    return {
        sku: skuOf(row),
        monthly: (row.monthly_data ?? []).map((entry) => ({
            month: entry.month as number, year: entry.year as number,
            base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
            ...m1ReadInputs(entry),
        })),
    };
}

/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
    return {
        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
    };
}

/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
}

/** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await client.get<Page<T>>(path, { ...query, page, take });
        rows.push(...result.items);
        if (result.items.length === 0 || rows.length >= result.total) return rows;

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "rg -n 'S12c-2 T24|flagged_item_component|category_case_merge' apps/api/scripts/item-gate" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
apps/api/scripts/item-gate/intended-slices.json:54:      "rule": { "group": "bom_need", "kind": "changed", "relation": "flagged_item_component" },
apps/api/scripts/item-gate/intended-slices.json:57:      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "relation": "flagged_item_component" },
apps/api/scripts/item-gate/intended-relations.ts:22:    "flagged_item_component", "paired_own_stock_recommendation", "own_issuance_safety", "category_case_merge",
apps/api/scripts/item-gate/intended-relations.ts:672:    flagged_item_component: flaggedItemComponent,
apps/api/scripts/item-gate/intended-relations.ts:675:    category_case_merge: (gap) => categoryCaseMerge(gap),
apps/api/scripts/item-gate/intended-s12.json:2:  "notes": "Intended differences of S12 (docs/modules/item/release/data.md section 8). ID2 (stock history) and ID5 (mapping file SKUs) need no row: the export reads stock at the cutover month only, and `compare --mapping` joins renamed SKUs. ID3 (merged category names) uses the relation `category_case_merge`: two spellings of one name (case and spaces) become one item category, so only a category difference that is equal after trim and case fold leaves the report (S12c-2 T24). ID1 uses `count_fg_stock`: it matches only a `changed` difference of `recommendation_quantity` for the SKUs that the side A export lists in `count_fg_stock_skus` (live FGs with count_fg_stock_in_rm_planning on and a live paired RM). ID6 uses `paired_fg`: it matches only the FG SKUs that the side A export lists in `paired_fg_skus` (live rows with raw_materials.paired_fg_id). ID6-BOM adds `self_line_contribution`: a bom_need difference of a paired SKU and month is removed only when side A minus side B equals the self-line quantity times the side A FG Forecast (final_forecast) of that SKU and month, after two-decimal rounding; any other bom_need difference stays a GAP. ID7 (values set by the mapping file) uses `mapping_value` and needs `compare --mapping`: STATUS removes master status PENDING to the mapped value; LEAD_TIME removes a suppliers lead_time whose side B value equals the mapped days (or is empty for `-`); PREFERRED_SUPPLIER removes is_preferred false to true of the named supplier; DROP_SUPPLIER removes the dropped supplier row missing on side B. Only the item and supplier of a mapping row match; the same field of another item stays a GAP.",
apps/api/scripts/item-gate/intended-s12.json:12:      "rule": { "group": "master", "field": "category", "kind": "changed", "relation": "category_case_merge" }

exec
/bin/zsh -lc "rg --files apps/api/scripts/item-gate | rg 'test|spec' && sed -n '640,700p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 exited 1 in 0ms:
exec
/bin/zsh -lc "rg --files apps/api | rg 'item-gate.*(test|spec)|intended.*test' " in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
apps/api/src/test/scripts/item-gate/export-data.test.ts
apps/api/src/test/scripts/item-gate/intended-slices.test.ts
apps/api/src/test/scripts/item-gate/export-results-relations.test.ts
apps/api/src/test/scripts/item-gate/allow-list.test.ts
apps/api/src/test/scripts/item-gate/export-results.test.ts
apps/api/src/test/scripts/item-gate/compare.test.ts

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/src/test/scripts/item-gate/export-results-relations.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { describe, expect, test } from "bun:test";
import { createGateApiClient } from "../../../../scripts/item-gate/api-client.js";
import { exportResults, type FetchLike } from "../../../../scripts/item-gate/export-results.js";

const ok = (data: unknown, status = 200): Response => new Response(JSON.stringify({ status: "success", data }), { status });
const month = { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null, other: 1 };

/** A fake API that serves the Others list apart from the main list, and RM rows with the planning inputs of the slice rules. */
function fakeApi(rmRow: unknown) {
    const reads: string[] = [];
    const fetchFake: FetchLike = async (input, init) => {
        const url = new URL(String(input));
        const path = url.pathname.replace(/^\/api\/app/, "");
        if ((init?.method ?? "GET") === "POST") return ok({ jobId: path.includes("/rm/") ? "rm-job" : "fg-job", state: "queued" }, 202);
        if (/^\/forecast\/(rm\/)?run\//.test(path)) return ok({ jobId: "j", state: "completed", progress: {} });
        if (path === "/forecast/settings") return ok({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3, use_lead_time: false });
        reads.push(`${path}?${url.searchParams.toString()}`);
        const isOthers = url.searchParams.get("is_others") === "true";
        const items = path === "/forecast/rm" ? [rmRow] : [{ sku: isOthers ? "OTHERS-1" : "FG-1", monthly_data: [month] }];
        return ok({ items: url.searchParams.get("page") === "1" ? items : [], total: 1, page: 1, take: 200 });
    };
    return { fetchFake, reads };
}

const RUN = { startMonth: 1, startYear: 2027, horizon: 1, sleep: async () => {} };
const client = (fetchFake: FetchLike) => createGateApiClient({ baseUrl: "http://localhost:3101", token: "t", fetch: fetchFake });

describe("exportResults: inputs of the slice rules (T8)", () => {
    test("reads the Others FG rows through GET /forecast with is_others=true, apart from the FG rows", async () => {
        const { fetchFake, reads } = fakeApi({ sku: "R1", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg.map((row) => row.sku)).toEqual(["FG-1"]);
        expect(result.fg_others?.map((row) => row.sku)).toEqual(["OTHERS-1"]);
        expect(reads.filter((read) => read.startsWith("/forecast?") && read.includes("is_others=true"))).toHaveLength(1);
    });

    test("an anchor member row gives safety stock, the paired FG stock, the member Base, and the yield", async () => {
        const { fetchFake } = fakeApi({
            sku: "KTB-1", current_stock: 12259,
            planning: {
                total_need: 1, recommendation_quantity: 74160, safety_stock: 5938, monthly: [],
                anchor: { paired_fg_stock: 3099, yield_per_anchor_unit: 144, base_recommendation_quantity: 74089 },
            },
        });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.rm[0]).toMatchObject({ sku: "KTB-1", safety_stock: 5938, stock: 3099, anchor_base: 74089, anchor_yield: 144 });
    });

    test("the effective total horizon of the row is exported; a row without it leaves the key out", async () => {
        const withHorizon = fakeApi({ sku: "FO-1", total_need_horizon_effective: 3, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect((await exportResults(client(withHorizon.fetchFake), RUN)).rm[0]).toMatchObject({ total_horizon: 3 });
        const without = fakeApi({ sku: "FO-2", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect(Object.keys((await exportResults(client(without.fetchFake), RUN)).rm[0]!)).not.toContain("total_horizon");
    });

    test("Q32: the anchor stock (current_stock) is reported apart from the paired FG stock", async () => {
        const { fetchFake } = fakeApi({
            sku: "KA-0.4MM", current_stock: 250,
            planning: { total_need: 1, recommendation_quantity: 1, monthly: [], anchor: { paired_fg_stock: 3772.43, yield_per_anchor_unit: null, base_recommendation_quantity: null } },
        });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row).toMatchObject({ anchor_stock: 250, paired_fg_stock: 3772.43 });
    });

    test("Q32: a row without an anchor has no paired FG stock key; a missing current stock leaves anchor_stock out", async () => {
        const { fetchFake } = fakeApi({ sku: "R3", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(Object.keys(row)).not.toContain("paired_fg_stock");
        expect(Object.keys(row)).not.toContain("anchor_stock");
    });

    test("a row without an anchor reads the current stock; a missing planning input is left out, never 0", async () => {
        const { fetchFake } = fakeApi({ sku: "R2", current_stock: 40, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row.stock).toBe(40);
        expect(Object.keys(row)).not.toContain("safety_stock");
        expect(Object.keys(row)).not.toContain("anchor_base");
        expect(Object.keys(row)).not.toContain("anchor_yield");
    });

    test("T24: the M1 read inputs of each FG month are exported; a missing one is left out", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg[0]!.monthly[0]).toEqual({
            month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null,
        });
    });

    test("T24: the forecast settings of the build are exported after the runs (mode and safety window)", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.settings).toEqual({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3 });
    });
});


exec
/bin/zsh -lc "sed -n '640,690p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "rg -n 'keeps the month that the netting|ID3: one item category|flagged_item_component|X1 with the MODEL M1' apps/api/src/test" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
apps/api/src/test/scripts/item-gate/intended-slices.test.ts:663:describe("ID3: one item category per name, case folded (item/release data.md ID3)", () => {
apps/api/src/test/scripts/item-gate/intended-slices.test.ts:752:describe("X1 with the MODEL M1 read in FG Forecast mode (rm-items ID6)", () => {

exec
/bin/zsh -lc "sed -n '650,800p' apps/api/src/test/scripts/item-gate/intended-slices.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
        const wrongTotal = b({ total: 19, recommendation: 13.25 });
        expect(view(await remaining(a(), wrongTotal))).toContain("bom_need|KA-1|-|total_need|19.25->19");
        const recommendation = b({ recommendation: 13 });
        expect(view(await remaining(a(), recommendation))).toEqual(["rm_recommendation|KA-1|-|recommendation_quantity|16.25->13"]);
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// S12c-2 T24 (plan note N14): rules for the production clone classes Q35, Q37.
// ---------------------------------------------------------------------------------------------------------------------

const GOOD = (sku: string, qty: string): DataRow => ({ sku, location_id: "wh-1", condition: "GOOD", qty, src_type: "FG", src_id: null });

describe("ID3: one item category per name, case folded (item/release data.md ID3)", () => {
    const rmMaster = (category: string): DataRow => ({ sku: "MB-1", type: "RM", name: "BOTOL", category, unit: "PCS", status: null, is_others: false, deleted: false, src_type: "RM", src_id: "id-MB-1" });
    const a = () => makeExport("A", { data: { master: [rmMaster("BOTOL")] } });
    test("removes a category that differs only in case and spaces", async () => {
        expect(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster(" Botol ")] }) }))).toEqual([]);
    });
    test("keeps a category with another name", async () => {
        expect(view(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster("Kaca")] }) })))).toEqual(["master|MB-1|-|category|BOTOL->Kaca"]);
    });
});

describe("P: a component of an FG item with Rencanakan Pembelian nets the stock and open PO (rm-items ID9, BR26a)", () => {
    // AT-1 is paired on side A, so side B plans it itself (plan_purchase, BR6). Gross 300 a month, GOOD stock 100, open PO 1000.
    // Side A: final = gross allocated against the stock = 200, 300, 300, 300; BOX-1 need = final + 43 of FG-9.
    // Side B: the BOM allocates the gross against stock + open PO (1100) = 0, 0, 0, 100; BOX-1 need = 43, 43, 43, 143.
    const gross = [300, 300, 300, 300];
    const fgs = () => [fgRow({ sku: "AT-1", gross, final: [200, 300, 300, 300] }), fgRow({ sku: "FG-9", gross: [43, 43, 43, 43], final: [43, 43, 43, 43] })];
    const data = { master: [FG_ACTIVE("AT-1"), FG_ACTIVE("FG-9")], stock: [GOOD("AT-1", "100.00")], recipe_lines: [LINE("AT-1", "BOX-1", "1"), LINE("FG-9", "BOX-1", "1")] };
    const openPo: OpenPoOutstanding[] = [{ sku: "AT-1", quantity: "1000" }];
    const a = () => makeExport("A", {
        paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
        rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1272, safety: 0, stock: 0 })],
    });
    const b = (need = [43, 43, 43, 143], po: OpenPoOutstanding[] | undefined = openPo) => makeExport("B", {
        data: twin(data), fg: fgs(), ...(po ? { openPo: po } : {}),
        rm: [rmRow({ sku: "BOX-1", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: need.reduce((sum, value) => sum + value, 0), safety: 0, stock: 0 })],
    });
    test("removes the need, the total, and the recommendation that the stock and open PO netting gives", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a month that the netting does not give", async () => {
        expect(view(await remaining(a(), b([43, 43, 44, 143])))).toContain("bom_need|BOX-1|2027-02|effective_need|343->44");
    });
    test("ID4: side A covers the need with its QC stock apart; side B counts it in the stock, so A recommendation uses the side B stock", async () => {
        const aQc = makeExport("A", {
            paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
            rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1072, safety: 0, stock: 0 })],
        });
        const bQc = makeExport("B", {
            data: twin(data), fg: fgs(), openPo,
            rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 72, safety: 0, stock: 200 })],
        });
        expect(await remaining(aQc, bQc)).toEqual([]);
        const wrong = makeExport("B", { data: twin(data), fg: fgs(), openPo, rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 80, safety: 0, stock: 200 })] });
        expect(view(await remaining(aQc, wrong))).toEqual(["rm_recommendation|BOX-1|-|recommendation_quantity|1072->80"]);
    });
    test("keeps the rows when side B exports no open PO (the netting cannot be rebuilt)", async () => {
        expect(view(await remaining(a(), b(undefined, [])))).toContain("bom_need|BOX-1|2026-12|effective_need|243->43");
    });
});

describe("R: a paired FG without the stock flag counts its own item stock (rm-items ID5)", () => {
    const a = () => makeExport("A", { paired: ["AT-2"], openPo: [], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [10, 10, 10, 10], total: 40, recommendation: 45, safety: 5, stock: 0 })] });
    const b = (recommendation = 15, safety = 5) => makeExport("B", { openPo: [], rm: [rmRow({ sku: "AT-2", need: [10, 10, 10, 10], total: 40, recommendation, safety, stock: 30 })] });
    test("removes max(0, total + safety - stock - open PO) on each side", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a recommendation that the own stock does not explain", async () => {
        expect(view(await remaining(a(), b(20)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->20"]);
    });
    test("X3 with R: side B plans the item's own gross (total 182) and counts its stock (275)", async () => {
        const fg = fgRow({ sku: "AT-2", gross: [91, 91, 91, 91], final: [0, 0, 0, 0] });
        const a3 = makeExport("A", { paired: ["AT-2"], openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [0, 0, 0, 0], total: 0, recommendation: 43, safety: 43, stock: 0, total_horizon: 2 })] });
        const b3 = (recommendation: number) => makeExport("B", { openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", need: [91, 91, 91, 91], total: 182, recommendation, safety: 43, stock: 275, total_horizon: 2 })] });
        expect(view(await remaining(a3, b3(0))).filter((row) => row.startsWith("rm_recommendation"))).toEqual([]);
        expect(view(await remaining(a3, b3(5))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|43->5"]);
    });
    test("keeps the row when the safety differs too", async () => {
        expect(view(await remaining(a(), b(16, 6)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->16"]);
    });
});

describe("S: a paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety (rm-items ID10, BR24)", () => {
    const master: DataRow = { ...FG_ACTIVE("NL-1"), status: "NEW_LAUNCHING" };
    const issuance: DataRow[] = ([[2026, 9, "0"], [2026, 10, "1"], [2026, 11, "0"]] as const).map(([year, month, qty]) => ({ sku: "NL-1", channel: "ONLINE", year, month, qty, src_type: "FG", src_id: null }));
    const settings = { forecast_method: "MODEL", fg_forecast_active: false, safety_window_months: 3 };
    const a = (status = master) => makeExport("A", { paired: ["NL-1"], openPo: [], data: { master: [status], issuance }, settings, rm: [rmRow({ sku: "NL-1", src: "id-NL-1", need: [0, 0, 0, 0], total: 0, recommendation: 0, safety: 0, stock: 0 })] });
    const b = (safety = 1 / 3, status = master) => makeExport("B", { openPo: [], data: twin({ master: [status], issuance }), settings, rm: [rmRow({ sku: "NL-1", need: [0, 0, 0, 0], total: 0, recommendation: safety, safety, stock: 0 })] });
    test("removes a safety that grows by the own issuance of the window / W", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a safety that the own issuance does not explain", async () => {
        expect(view(await remaining(a(), b(2 / 3)))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.67"]);
    });
    test("keeps the row of an ACTIVE FG (main counts its issuance too)", async () => {
        expect(view(await remaining(a(FG_ACTIVE("NL-1")), b(1 / 3, FG_ACTIVE("NL-1"))))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.33"]);
    });
});

describe("X1 with the MODEL M1 read in FG Forecast mode (rm-items ID6)", () => {
    // M1 read = max(0, final - base x (ratio + add ratio) / 100) = 64.17 - 37.33 x 71.88% = 37.34; round 37 x 1.5 = 55.5. Side A floors: 55.
    const m1 = { model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: 21.88 };
    const fg = (): FgResultRow => ({
        sku: "FG-1", monthly: PERIODS.map(([year, month], index) => ({
            year, month, base_forecast: index === 0 ? 37.33 : 10, gross_forecast: index === 0 ? 64.17 : 10, final_forecast: index === 0 ? 64.17 : 10,
            ...(index === 0 ? m1 : { model_used: "MODEL", is_actionable: true, safety_stock_ratio: null, add_ss_ratio: null }),
        })),
    });
    const settings = { forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 4 };
    const data = (stock: DataRow[] = []) => ({ master: [FG_ACTIVE("FG-1")], stock, recipe_lines: [LINE("FG-1", "FO-1", "1.5")] });
    const a = (stock: DataRow[] = []) => makeExport("A", { data: data(stock), settings, fg: [fg()], openPo: [], rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [55, 15, 15, 15], total: 100, recommendation: 100, safety: 0, stock: 0 })] });
    const b = (m1Need = 55.5, stock: DataRow[] = []) => makeExport("B", {
        data: twin(data(stock)), settings, fg: [fg()], openPo: [],
        rm: [rmRow({ sku: "FO-1", need: [m1Need, 15, 15, 15], total: m1Need + 45, recommendation: m1Need + 45, safety: 0, stock: 0 })],
    });
    test("removes the M1 floor difference that the M1 read gives", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps an M1 need that the M1 read does not give", async () => {
        expect(view(await remaining(a(), b(56)))).toContain("bom_need|FO-1|2026-12|effective_need|55->56");
    });
    test("keeps the rows when the FG holds stock (the exported final is after the stock allocation)", async () => {
        const stock = [GOOD("FG-1", "5.00")];
        expect(view(await remaining(a(stock), b(55.5, stock)))).toContain("bom_need|FO-1|2026-12|effective_need|55->55.5");
    });
});

codex
Saya menemukan satu celah pada cakupan tes P: kasus yang diklaim sebagai ekspor PO yang hilang sebenarnya memasok daftar kosong. Saya sedang memastikan nomor baris dan batas cakupan sebelum menyimpulkan.
codex
Verdict: REVISE  
Summary: [Likely] Relasi P menolak ekspor yang tidak memuat data open PO, tetapi tes yang dimaksud tidak menguji kondisi tersebut. Tes memasok daftar kosong, yang berarti data tersedia dan tidak ada PO.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/test/scripts/item-gate/intended-slices.test.ts:705
  evidence: Tes berjudul “keeps the rows when side B exports no open PO” memanggil `b(undefined, [])`. Helper menambahkan `openPo: []` karena array kosong truthy, sehingga ekspor tetap memiliki data open PO. Cabang relasi untuk `openPoB === undefined` tidak tercakup.
  fix: Tambahkan tes yang membuat ekspor sisi B tanpa properti `openPo`, lalu pastikan GAP tetap ada.

Coverage: Membaca slice penuh, implementasi relasi, tipe dan ekstraksi ekspor, dispatcher relasi, serta tes relasi yang disentuh. Tidak menjalankan tes.
Limitations: Tidak meninjau slice lain atau memverifikasi hasil pada production clones.
```

## Slice 6

```text
Verdict: APPROVED | REVISE | BLOCKED
Summary: [1–3 sentences]

Findings:
- id: F1
  severity: high | medium | low
  rule: [rule ID, or "-"]
  path: [path:line]
  evidence: [evidence]
  fix: [suggested fix]

Coverage: [what you checked]
Limitations: [what you could not check]

codex
Saya akan membaca seluruh slice terlebih dahulu, lalu membandingkan relasi ekspor dengan implementasi dan dokumen yang disebutkan. Saya tidak akan mengubah file atau menjalankan tes.
exec
/bin/zsh -lc 'cat /tmp/item-s12c2/review/code-slice-5' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
+    });
+    test("keeps an M1 need that the M1 read does not give", async () => {
+        expect(view(await remaining(a(), b(56)))).toContain("bom_need|FO-1|2026-12|effective_need|55->56");
+    });
+    test("keeps the rows when the FG holds stock (the exported final is after the stock allocation)", async () => {
+        const stock = [GOOD("FG-1", "5.00")];
+        expect(view(await remaining(a(stock), b(55.5, stock)))).toContain("bom_need|FO-1|2026-12|effective_need|55->55.5");
+    });
+});
diff --git a/docs/modules/forecast/rm-items/README.md b/docs/modules/forecast/rm-items/README.md
index d2c18680b..7ad6a80f7 100644
--- a/docs/modules/forecast/rm-items/README.md
+++ b/docs/modules/forecast/rm-items/README.md
@@ -132,10 +132,12 @@ gets the change only at the final release, after the release gate comparison.
 | ID2 | TESTER = members of a valid anchor group | TESTER = FG items with SKU prefix `KT` and "Rencanakan Pembelian", and RM items with SKU prefix `KA-` | User, 2026-12-07, 2026-12-09 |
 | ID3 | Tester safety = group `safety_percentage` | A KT item uses its standard FG item safety | User, 2026-12-07 |
 | ID4 | Stock = GOOD month row outside QC; "Di QC" (GOOD + HOLD in QC) covers the need; "Belum SO bulan ini" mark | Stock = one live GOOD total over every live Warehouse, QC included; no "Di QC" column; HOLD does not count; no "Belum SO" mark | User, 2026-12-09 |
-| ID5 | A paired RM is planned; PS1 counts the paired FG stock (`count_fg_stock_in_rm_planning`) | No paired RM. An FG item with "Rencanakan Pembelian" is planned itself and counts its own stock | User, 2026-12-07 (D14) |
+| ID5 | A paired RM is planned; PS1 counts the paired FG stock (`count_fg_stock_in_rm_planning`) | No paired RM. An FG item with "Rencanakan Pembelian" is planned itself and counts its own stock. Without the stock flag, `main` planned the paired RM with the RM stock only, so the item recommendation drops by its stock (S12c-2 Q35) | User, 2026-12-07 (D14) |
 | ID6 | Recipe lines without a unit (hidden decimals such as 0.003910 KG) | Item recipe lines with a unit, converted by the item unit conversion On a migrated recipe line (S12a) the quantity keeps its decimals; `main` floors each line to whole units, so the BOM need differs by less than one unit per line (S12c-1 T7, user 2026-12-18). | F1, user 2026-12-07 |
 | ID7 | Eligible FG in the BOM: ACTIVE and FAVOURITE | ACTIVE FG items (inherits S8 ID2) | S8 |
 | ID8 | Several preferred suppliers keep an RM in "All" only | An item has at most one preferred supplier, so the case does not exist | `schema.prisma:4296` |
+| ID9 | The BOM passes the final forecast of a paired FG to its recipe components | An FG item with "Rencanakan Pembelian" allocates its gross forecast against its stock and then its open PO before its components (BR26a); for example the components of an atomizer bought complete get no need for the months that its stock and open PO cover | User 2026-12-19 (S12c-2 Q35) |
+| ID10 | The issuance of an FG outside ACTIVE and FAVOURITE adds nothing to the safety of its paired RM | An FG item counts its own issuance in its safety whatever its status (BR24); for example a NEW_LAUNCHING item with 1 issued in the window gets safety 1 / W | User 2026-12-19 (S12c-2 Q37) |
 
 `staging` gaps until a later slice (not release differences): Discontinue notes read-only until S9; Open PO = 0 and no Kandidat WO or PO allocation for
 items until S4; Prodev supply = 0 until S9. The S3b-1 stop of RM_ENGINE mode (409 `RM_ENGINE_NOT_ON_ITEMS`) ended with S3b-2.
diff --git a/docs/modules/item/release/data.md b/docs/modules/item/release/data.md
index 9035a1896..5272adc20 100644
--- a/docs/modules/item/release/data.md
+++ b/docs/modules/item/release/data.md
@@ -200,5 +200,6 @@ Rules of this section that the gate applies (the report names them `item/release
 | `ID7-X2` | FG Forecast of a paired FG allocates against the stock that holds the paired RM stock | Q26 |
 | `ID7-X4` | A component of paired FGs follows that allocation | Q26 |
 | `ID7-X2-ANCHOR-NEED`, `ID7-X2-ANCHOR-RECOMMENDATION` | KA need and recommendation from the stock and open PO of the KT members | Q26, Q31 |
+| `ID3` (S12 file) | A category name that differs only in case or spaces (BR5: one item category per name) | Q8; S12c-2 Q37 |
 
 The corrected KT lines of Q30 are intended under `forecast/rm-items` ID6 (rule `ID6-Z1`). The report lists each one with both values ("Corrected lines (Q30)").

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
type RmFacts = { months: number; firstPeriod?: string; horizon?: number; total: number | null; safety?: number; stock?: number; anchorStock?: number; base?: number; yield?: number };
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    return {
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
    if (entry.actionable && hasRatio && (entry.base === undefined || entry.base === null)) return null;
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

exec
/bin/zsh -lc "sed -n '301,520p' apps/api/scripts/item-gate/intended-relations.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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
    const coverA = (stock: number): number => Math.max(0, totalA + rowA.safety! - stock - (facts.openPoA?.get(gap.sku) ?? 0));
    const recommendationB = Math.max(0, totalB + rowB.safety - rowB.stock - (facts.openPoB?.get(gap.sku) ?? 0));
    // ID4 (rm-items): side A covers the need with its QC stock ("Di QC") apart from its stock; side B counts the QC stock in its one live GOOD total.
    // So side A also obeys the relation with the side B stock as its cover (T24, mandalika FO-GOR: 201,750 + 1,000,000 in QC).
    const aObeys = equals(gap.a, coverA(rowA.stock)) || (rowB.stock > rowA.stock && equals(gap.a, coverA(rowB.stock)));
    return aObeys && equals(gap.b, recommendationB);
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

/** Recommendation of one side from its exported fields: max(0, total + safety - stock - open PO). Null when a field is missing. */
function recommendationOf(row: RmFacts, openPo: ReadonlyMap<string, number> | undefined, sku: string): number | null {
    if (row.total === null || row.safety === undefined || row.stock === undefined || openPo === undefined) return null;
    return Math.max(0, row.total + row.safety - row.stock - (openPo.get(sku) ?? 0));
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
    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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
    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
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

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/export-results.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { GateApiError, type FetchLike, type GateApiClient } from "./api-client.js";

export type { FetchLike } from "./api-client.js";

/**
 * T24 (plan S12c-2 N14): `model_used`, `is_actionable`, `safety_stock_ratio`, and `add_ss_ratio` are the inputs of the MODEL M1 read of the BOM
 * (`recipe-bom.shared.ts` resolveModelSafety on both builds). A field the API row lacks is left out. The compare step never compares them.
 */
export type FgMonth = {
    month: number; year: number; base_forecast: number | null; gross_forecast: number | null; final_forecast: number | null;
    model_used?: string | null; is_actionable?: boolean | null; safety_stock_ratio?: number | null; add_ss_ratio?: number | null;
};
export type FgResultRow = { sku: string; monthly: FgMonth[] };
export type RmMonth = { month: number; year: number; effective_need: number };
/**
 * `rm_slug` is the slug of the side A API row. Side A resolves it to the RM id (`src_type` RM, `src_id`), so an RM without
 * a barcode joins its `id:<uuid>` mapping row. The compare step never compares these three fields.
 */
export type RmResultRow = {
    sku: string; total_need: number | null; recommendation_quantity: number | null; monthly: RmMonth[];
    rm_slug?: string; src_type?: "RM"; src_id?: string | null;
    /**
     * Inputs of the value relations of the slice rules (T8), read from the same API row. `safety_stock`: planning safety stock;
     * `stock`: the paired FG stock of an anchor member (side A) or the current stock; `anchor_base` and `anchor_yield`: the
     * member Base before the whole-sheet rounding and the pieces per sheet (side A, anchor group members only).
     */
    safety_stock?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    /**
     * Q32: `anchor_stock` is the own stock of the row (`current_stock`: the KA stock, 250 in the dev analysis) and `paired_fg_stock`
     * is the stock of the paired FGs in sheets (3,772.43 there). `stock` keeps its meaning for the relations (the paired FG stock when it exists).
     */
    anchor_stock?: number; paired_fg_stock?: number;
    /** `total_need_horizon_effective` of the API row: the first months of the monthly list that `total_need` sums. Absent in an export made before T9 rerun 6. */
    total_horizon?: number;
};
/** `skipped_fg_forecast_mode`: the build refused the RM run because FG Forecast mode is active (code RM_RUN_FG_FORECAST_ACTIVE). */
export type RunState = "completed" | "skipped_fg_forecast_mode";
/** The run states are absent from an export made before Q1. */
export type ResultExport = {
    fg: FgResultRow[]; rm: RmResultRow[]; fg_run?: RunState; rm_run?: RunState;
    /** FG Forecast rows of the Others FGs (`GET /forecast?is_others=true`). The compare step never reads them; the rules of X2 to X4 do (T8). */
    fg_others?: FgResultRow[];
    /** T24: the forecast settings of the build, read after the runs (`GET /forecast/settings`). The relations read the mode and the safety window. */
    settings?: ForecastSettingsFacts;
};
export type ForecastSettingsFacts = { forecast_method: string; fg_forecast_active: boolean; safety_window_months: number };

/** The API code of the 409 that the RM run answers when FG Forecast mode is active (S3b rule). */
export const RM_RUN_FG_FORECAST_ACTIVE = "RM_RUN_FG_FORECAST_ACTIVE";

export type ResultOptions = {
    startMonth: number;
    startYear: number;
    horizon: number;
    take?: number;
    /** Wait between two polls, in milliseconds. */
    pollMs?: number;
    maxPolls?: number;
    /** Page cap of each list read (default 1000 pages, 200,000 rows at the default take). */
    maxPages?: number;
    sleep?: (ms: number) => Promise<void>;
};

type RunStatus = { jobId: string; state: "queued" | "active" | "completed" | "failed"; error?: string };
type Page<T> = { items: T[]; total: number };

// Side A (`main`) names a row by `fg_code` / `rm_code`; side B (`staging`) by `sku` (ADR 0031 → Gate endpoints).
type RawFgRow = { sku?: string | null; fg_code?: string | null; monthly_data?: Array<Partial<FgMonth>> };
type RawRmRow = {
    sku?: string | null; rm_code?: string | null; rm_slug?: string | null; total_need?: number; recommendation_quantity?: number; current_stock?: number;
    total_need_horizon_effective?: number;
    planning?: {
        total_need?: number; recommendation_quantity?: number; safety_stock?: number; monthly?: Array<{ month: number; year: number; effective_need: number }>;
        anchor?: { paired_fg_stock?: number | null; yield_per_anchor_unit?: number | null; base_recommendation_quantity?: number | null } | null;
    };
};

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

/** The optional fields of an RM row that the slice rules read. A field the API row lacks is left out, never read as 0. */
function relationInputs(row: RawRmRow): Pick<RmResultRow, "safety_stock" | "stock" | "anchor_base" | "anchor_yield" | "anchor_stock" | "paired_fg_stock" | "total_horizon"> {
    const anchor = row.planning?.anchor;
    const stock = finite(anchor?.paired_fg_stock) ? anchor.paired_fg_stock : row.current_stock;
    return {
        ...(finite(row.planning?.safety_stock) ? { safety_stock: row.planning.safety_stock } : {}),
        ...(finite(stock) ? { stock } : {}),
        ...(finite(row.current_stock) ? { anchor_stock: row.current_stock } : {}),
        ...(finite(row.total_need_horizon_effective) ? { total_horizon: row.total_need_horizon_effective } : {}),
        ...(finite(anchor?.paired_fg_stock) ? { paired_fg_stock: anchor.paired_fg_stock } : {}),
        ...(finite(anchor?.base_recommendation_quantity) ? { anchor_base: anchor.base_recommendation_quantity } : {}),
        ...(finite(anchor?.yield_per_anchor_unit) ? { anchor_yield: anchor.yield_per_anchor_unit } : {}),
    };
}

const DEFAULT_TAKE = 200;
const DEFAULT_POLL_MS = 2_000;
const DEFAULT_MAX_POLLS = 900;
const DEFAULT_MAX_PAGES = 1_000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts one run through the build's API and waits for its status. Throws on `failed` or when the poll limit ends. */
async function runAndWait(client: GateApiClient, label: "FG" | "RM", runPath: string, body: unknown, options: ResultOptions): Promise<void> {
    const sleep = options.sleep ?? defaultSleep;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const started = await client.post<RunStatus>(runPath, body);
    for (let poll = 0; poll < maxPolls; poll += 1) {
        const status = await client.get<RunStatus>(`${runPath}/${encodeURIComponent(started.jobId)}`);
        if (status.state === "completed") return;
        if (status.state === "failed") throw new Error(`Run ${label} gagal: ${status.error ?? "tanpa pesan"}`);
        await sleep(options.pollMs ?? DEFAULT_POLL_MS);
    }
    throw new Error(`Run ${label} tidak selesai setelah ${maxPolls} kali cek`);
}

function toFgResult(row: RawFgRow): FgResultRow {
    return {
        sku: skuOf(row),
        monthly: (row.monthly_data ?? []).map((entry) => ({
            month: entry.month as number, year: entry.year as number,
            base_forecast: entry.base_forecast ?? null, gross_forecast: entry.gross_forecast ?? null, final_forecast: entry.final_forecast ?? null,
            ...m1ReadInputs(entry),
        })),
    };
}

/** T24: the MODEL M1 read inputs of one API month. A key the row lacks stays out; a present null stays null. */
function m1ReadInputs(entry: Partial<FgMonth>): Pick<FgMonth, "model_used" | "is_actionable" | "safety_stock_ratio" | "add_ss_ratio"> {
    return {
        ...(entry.model_used !== undefined ? { model_used: entry.model_used } : {}),
        ...(entry.is_actionable !== undefined ? { is_actionable: entry.is_actionable } : {}),
        ...(entry.safety_stock_ratio !== undefined ? { safety_stock_ratio: entry.safety_stock_ratio } : {}),
        ...(entry.add_ss_ratio !== undefined ? { add_ss_ratio: entry.add_ss_ratio } : {}),
    };
}

/** T24: the settings the relations read. A field of another type leaves the whole object out, so a relation that needs it refuses. */
function settingsFacts(raw: Partial<Record<keyof ForecastSettingsFacts, unknown>>): ForecastSettingsFacts | undefined {
    const { forecast_method: method, fg_forecast_active: active, safety_window_months: window } = raw;
    if (typeof method !== "string" || typeof active !== "boolean" || typeof window !== "number" || !Number.isInteger(window) || window < 1) return undefined;
    return { forecast_method: method, fg_forecast_active: active, safety_window_months: window };
}

/** Reads every page of a list. The page cap stops a wrong API answer with an endless `total` (as `maxPolls` does for a run). */
async function readAllPages<T>(client: GateApiClient, path: string, query: Record<string, string | number>, take: number, maxPages: number): Promise<T[]> {
    const rows: T[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await client.get<Page<T>>(path, { ...query, page, take });
        rows.push(...result.items);
        if (result.items.length === 0 || rows.length >= result.total) return rows;

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

exec
/bin/zsh -lc "sed -n '151,300p' apps/api/scripts/item-gate/intended.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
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

/** Removes each GAP that the first matching row covers. `applied` counts the GAPs per row, rows with no match included. */
export function applyIntended(
    gaps: readonly Gap[], intended: readonly IntendedDifference[], context: IntendedContext = {},
): { gaps: Gap[]; applied: AppliedDifference[] } {
    const counts = new Map<IntendedDifference, number>(intended.map((row) => [row, 0]));
    const removed = new Map<IntendedDifference, RemovedValue[]>();
    const remaining: Gap[] = [];
    for (const gap of gaps) {
        const row = intended.find((candidate) => matches(candidate.rule, gap, context));
        if (row) {
            counts.set(row, (counts.get(row) ?? 0) + 1);
            if (row.rule.list_values === true) removed.set(row, [...(removed.get(row) ?? []), { sku: gap.sku, key: gap.key, field: gap.field, a: gap.a, b: gap.b }]);
        } else remaining.push(gap);
    }
    return {
        gaps: remaining,
        applied: intended.map((row) => ({ id: row.id, area: row.area, count: counts.get(row) ?? 0, ...(removed.has(row) ? { removed: removed.get(row)! } : {}) })),
    };
}

exec
/bin/zsh -lc 'rg -n "flagged_item_component|paired_own_stock|own_issuance_safety|category_case_merge|M1 need|stock (holds|allocation)" apps/api/scripts/item-gate' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
apps/api/scripts/item-gate/intended-slices.json:51:      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "paired_fg": true, "relation": "paired_own_stock_recommendation" },
apps/api/scripts/item-gate/intended-slices.json:54:      "rule": { "group": "bom_need", "kind": "changed", "relation": "flagged_item_component" },
apps/api/scripts/item-gate/intended-slices.json:57:      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "relation": "flagged_item_component" },
apps/api/scripts/item-gate/intended-slices.json:60:      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "paired_fg": true, "relation": "own_issuance_safety" },
apps/api/scripts/item-gate/intended-s12.json:2:  "notes": "Intended differences of S12 (docs/modules/item/release/data.md section 8). ID2 (stock history) and ID5 (mapping file SKUs) need no row: the export reads stock at the cutover month only, and `compare --mapping` joins renamed SKUs. ID3 (merged category names) uses the relation `category_case_merge`: two spellings of one name (case and spaces) become one item category, so only a category difference that is equal after trim and case fold leaves the report (S12c-2 T24). ID1 uses `count_fg_stock`: it matches only a `changed` difference of `recommendation_quantity` for the SKUs that the side A export lists in `count_fg_stock_skus` (live FGs with count_fg_stock_in_rm_planning on and a live paired RM). ID6 uses `paired_fg`: it matches only the FG SKUs that the side A export lists in `paired_fg_skus` (live rows with raw_materials.paired_fg_id). ID6-BOM adds `self_line_contribution`: a bom_need difference of a paired SKU and month is removed only when side A minus side B equals the self-line quantity times the side A FG Forecast (final_forecast) of that SKU and month, after two-decimal rounding; any other bom_need difference stays a GAP. ID7 (values set by the mapping file) uses `mapping_value` and needs `compare --mapping`: STATUS removes master status PENDING to the mapped value; LEAD_TIME removes a suppliers lead_time whose side B value equals the mapped days (or is empty for `-`); PREFERRED_SUPPLIER removes is_preferred false to true of the named supplier; DROP_SUPPLIER removes the dropped supplier row missing on side B. Only the item and supplier of a mapping row match; the same field of another item stays a GAP.",
apps/api/scripts/item-gate/intended-s12.json:12:      "rule": { "group": "master", "field": "category", "kind": "changed", "relation": "category_case_merge" }
apps/api/scripts/item-gate/intended-relations.ts:22:    "flagged_item_component", "paired_own_stock_recommendation", "own_issuance_safety", "category_case_merge",
apps/api/scripts/item-gate/intended-relations.ts:247: * when the build reads a MODEL M1 (the exported final is after the stock allocation, so the read cannot be rebuilt).
apps/api/scripts/item-gate/intended-relations.ts:672:    flagged_item_component: flaggedItemComponent,
apps/api/scripts/item-gate/intended-relations.ts:673:    paired_own_stock_recommendation: pairedOwnStockRecommendation,
apps/api/scripts/item-gate/intended-relations.ts:674:    own_issuance_safety: ownIssuanceSafety,
apps/api/scripts/item-gate/intended-relations.ts:675:    category_case_merge: (gap) => categoryCaseMerge(gap),

exec
/bin/zsh -lc "rg --files apps/api/scripts/item-gate | rg '(test|spec)\\.'" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 exited 1 in 0ms:
exec
/bin/zsh -lc 'rg -n "intended-relations|flagged_item_component|paired_own_stock" apps/api/src/test apps/api/scripts' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
apps/api/scripts/item-gate/intended-slices.json:2:  "notes": "Intended differences of the earlier slices (plan S12c-1 N4): one entry per ID row of the Intended differences table of each slice doc. `slice` and `doc_id` name the doc row; the entry `id` is `<slice>#<doc_id>` plus `-<class>` when one doc row has several classes. An entry holds exactly one of: `rule` (value relation of intended-relations.ts: it removes only a difference whose side A and side B values obey the relation, so another difference of the same SKU stays a GAP); `no_gap` with a `reason` (the row is outside the gate export, or the T6 gate runs on the development clones found no GAP of its kind and no rule is written, so a GAP of its kind would stay visible); `covered_by` (the row of intended-s12.json that removes it). The completeness test reads the ID tables of the slice docs and fails on a missing or extra ID. Classes: X1 whole-unit floor, X2 paired RM stock in the FG item stock, X3 own gross forecast of a paired FG item, X4 component that follows X2, X6 Kertas Tester member recommendation, Y3 Kertas Absorb need of 0. X5 (KA unit conversion) and Y2 (Others paired items) are fixed in code (T8b, T8c) and have no rule.",
apps/api/scripts/item-gate/intended-slices.json:51:      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "paired_fg": true, "relation": "paired_own_stock_recommendation" },
apps/api/scripts/item-gate/intended-slices.json:54:      "rule": { "group": "bom_need", "kind": "changed", "relation": "flagged_item_component" },
apps/api/scripts/item-gate/intended-slices.json:57:      "rule": { "group": "rm_recommendation", "field": "recommendation_quantity", "kind": "changed", "relation": "flagged_item_component" },
apps/api/scripts/item-gate/intended-relations.ts:22:    "flagged_item_component", "paired_own_stock_recommendation", "own_issuance_safety", "category_case_merge",
apps/api/scripts/item-gate/intended-relations.ts:672:    flagged_item_component: flaggedItemComponent,
apps/api/scripts/item-gate/intended-relations.ts:673:    paired_own_stock_recommendation: pairedOwnStockRecommendation,
apps/api/scripts/item-gate/intended.ts:7:import { RELATIONS, buildRelationFacts, obeysRelation, type RelationFacts } from "./intended-relations.js";
apps/api/scripts/item-gate/intended.ts:45:     * Only a difference whose side A and side B values obey the named value relation (T8, N2; `intended-relations.ts`).

exec
/bin/zsh -lc "rg --files apps/api | rg 'item-gate.*(test|spec)|item.*gate.*test'" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
apps/api/src/test/scripts/item-gate/export-data.test.ts
apps/api/src/test/scripts/item-gate/intended-slices.test.ts
apps/api/src/test/scripts/item-gate/export-results-relations.test.ts
apps/api/src/test/scripts/item-gate/allow-list.test.ts
apps/api/src/test/scripts/item-gate/export-results.test.ts
apps/api/src/test/scripts/item-gate/compare.test.ts

exec
/bin/zsh -lc "sed -n '1,150p' apps/api/src/test/scripts/item-gate/export-results-relations.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { describe, expect, test } from "bun:test";
import { createGateApiClient } from "../../../../scripts/item-gate/api-client.js";
import { exportResults, type FetchLike } from "../../../../scripts/item-gate/export-results.js";

const ok = (data: unknown, status = 200): Response => new Response(JSON.stringify({ status: "success", data }), { status });
const month = { month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null, other: 1 };

/** A fake API that serves the Others list apart from the main list, and RM rows with the planning inputs of the slice rules. */
function fakeApi(rmRow: unknown) {
    const reads: string[] = [];
    const fetchFake: FetchLike = async (input, init) => {
        const url = new URL(String(input));
        const path = url.pathname.replace(/^\/api\/app/, "");
        if ((init?.method ?? "GET") === "POST") return ok({ jobId: path.includes("/rm/") ? "rm-job" : "fg-job", state: "queued" }, 202);
        if (/^\/forecast\/(rm\/)?run\//.test(path)) return ok({ jobId: "j", state: "completed", progress: {} });
        if (path === "/forecast/settings") return ok({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3, use_lead_time: false });
        reads.push(`${path}?${url.searchParams.toString()}`);
        const isOthers = url.searchParams.get("is_others") === "true";
        const items = path === "/forecast/rm" ? [rmRow] : [{ sku: isOthers ? "OTHERS-1" : "FG-1", monthly_data: [month] }];
        return ok({ items: url.searchParams.get("page") === "1" ? items : [], total: 1, page: 1, take: 200 });
    };
    return { fetchFake, reads };
}

const RUN = { startMonth: 1, startYear: 2027, horizon: 1, sleep: async () => {} };
const client = (fetchFake: FetchLike) => createGateApiClient({ baseUrl: "http://localhost:3101", token: "t", fetch: fetchFake });

describe("exportResults: inputs of the slice rules (T8)", () => {
    test("reads the Others FG rows through GET /forecast with is_others=true, apart from the FG rows", async () => {
        const { fetchFake, reads } = fakeApi({ sku: "R1", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg.map((row) => row.sku)).toEqual(["FG-1"]);
        expect(result.fg_others?.map((row) => row.sku)).toEqual(["OTHERS-1"]);
        expect(reads.filter((read) => read.startsWith("/forecast?") && read.includes("is_others=true"))).toHaveLength(1);
    });

    test("an anchor member row gives safety stock, the paired FG stock, the member Base, and the yield", async () => {
        const { fetchFake } = fakeApi({
            sku: "KTB-1", current_stock: 12259,
            planning: {
                total_need: 1, recommendation_quantity: 74160, safety_stock: 5938, monthly: [],
                anchor: { paired_fg_stock: 3099, yield_per_anchor_unit: 144, base_recommendation_quantity: 74089 },
            },
        });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.rm[0]).toMatchObject({ sku: "KTB-1", safety_stock: 5938, stock: 3099, anchor_base: 74089, anchor_yield: 144 });
    });

    test("the effective total horizon of the row is exported; a row without it leaves the key out", async () => {
        const withHorizon = fakeApi({ sku: "FO-1", total_need_horizon_effective: 3, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect((await exportResults(client(withHorizon.fetchFake), RUN)).rm[0]).toMatchObject({ total_horizon: 3 });
        const without = fakeApi({ sku: "FO-2", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        expect(Object.keys((await exportResults(client(without.fetchFake), RUN)).rm[0]!)).not.toContain("total_horizon");
    });

    test("Q32: the anchor stock (current_stock) is reported apart from the paired FG stock", async () => {
        const { fetchFake } = fakeApi({
            sku: "KA-0.4MM", current_stock: 250,
            planning: { total_need: 1, recommendation_quantity: 1, monthly: [], anchor: { paired_fg_stock: 3772.43, yield_per_anchor_unit: null, base_recommendation_quantity: null } },
        });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row).toMatchObject({ anchor_stock: 250, paired_fg_stock: 3772.43 });
    });

    test("Q32: a row without an anchor has no paired FG stock key; a missing current stock leaves anchor_stock out", async () => {
        const { fetchFake } = fakeApi({ sku: "R3", planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(Object.keys(row)).not.toContain("paired_fg_stock");
        expect(Object.keys(row)).not.toContain("anchor_stock");
    });

    test("a row without an anchor reads the current stock; a missing planning input is left out, never 0", async () => {
        const { fetchFake } = fakeApi({ sku: "R2", current_stock: 40, planning: { total_need: 1, recommendation_quantity: 1, monthly: [] } });
        const row = (await exportResults(client(fetchFake), RUN)).rm[0]!;
        expect(row.stock).toBe(40);
        expect(Object.keys(row)).not.toContain("safety_stock");
        expect(Object.keys(row)).not.toContain("anchor_base");
        expect(Object.keys(row)).not.toContain("anchor_yield");
    });

    test("T24: the M1 read inputs of each FG month are exported; a missing one is left out", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.fg[0]!.monthly[0]).toEqual({
            month: 1, year: 2027, base_forecast: 10, gross_forecast: 12, final_forecast: 11, model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: null,
        });
    });

    test("T24: the forecast settings of the build are exported after the runs (mode and safety window)", async () => {
        const { fetchFake } = fakeApi({ sku: "RM-1", planning: { total_need: 0, recommendation_quantity: 0, monthly: [] } });
        const result = await exportResults(client(fetchFake), RUN);
        expect(result.settings).toEqual({ forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 3 });
    });
});


exec
/bin/zsh -lc "sed -n '1,150p' apps/api/src/test/scripts/item-gate/intended-slices.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { compareExports, type Gap } from "../../../../scripts/item-gate/compare.js";
import { DATA_GROUPS, type AnchorMember, type DataGroup, type DataRow, type OpenPoOutstanding, type RecipeLineRatio } from "../../../../scripts/item-gate/export-data.js";
import { renderGapReport } from "../../../../scripts/item-gate/gap-report.js";
import type { GateExport } from "../../../../scripts/item-gate/index.js";
import type { FgResultRow, ResultExport, RmResultRow } from "../../../../scripts/item-gate/export-results.js";
import {
    SLICE_INTENDED_PATH, applyIntended, buildIntendedContext, loadIntendedFiles, parseIntendedEntries, type IntendedDifference,
} from "../../../../scripts/item-gate/intended.js";

// ---------------------------------------------------------------------------------------------------------------------
// Completeness (T8): one entry for every ID row of every slice doc of N4, and no entry for an ID that no doc holds.
// ---------------------------------------------------------------------------------------------------------------------

const DOC_ROOT = new URL("../../../../../../docs/modules/", import.meta.url);
/** The slice docs of plan note N4, by slice name. Each holds one "Intended differences" table of `| ID<n> | ...` rows. */
const SLICE_DOCS: Record<string, string> = {
    "forecast/fg-items": "forecast/fg-items/README.md",
    "forecast/rm-items": "forecast/rm-items/README.md",
    "forecast/discontinue-items": "forecast/discontinue-items/README.md",
    "prodev/items": "prodev/items/README.md",
    "purchase/po-qc-items": "purchase/po-qc-items/README.md",
    "outlet/items": "outlet/items/README.md",
    "integration/items": "integration/items/README.md",
    "item/release": "item/release/data.md",
};

/** The ID rows of the section whose heading names the intended differences, up to the next `## ` heading. */
function docIds(markdown: string): string[] {
    const lines = markdown.split("\n");
    const start = lines.findIndex((line) => /^## .*Intended differences/i.test(line));
    if (start < 0) throw new Error("no Intended differences section");
    const ids: string[] = [];
    for (const line of lines.slice(start + 1)) {
        if (line.startsWith("## ")) break;
        const match = /^\| (ID\d+) \|/.exec(line);
        if (match) ids.push(match[1]!);
    }
    return ids;
}

const readSliceFile = async () => parseIntendedEntries(await readFile(SLICE_INTENDED_PATH, "utf8"), "intended-slices.json");

describe("intended-slices.json completeness", () => {
    for (const [slice, path] of Object.entries(SLICE_DOCS)) {
        test(`${slice}: holds one entry per ID row of the doc, and no extra ID`, async () => {
            const ids = docIds(await readFile(new URL(path, DOC_ROOT), "utf8"));
            expect(ids.length).toBeGreaterThan(0);
            const entries = (await readSliceFile()).filter((entry) => entry.slice === slice);
            const covered = new Set(entries.map((entry) => entry.doc_id ?? ""));
            expect([...ids].filter((id) => !covered.has(id))).toEqual([]);
            expect([...covered].filter((id) => !ids.includes(id))).toEqual([]);
        });
    }

    test("every entry names a known slice", async () => {
        for (const entry of await readSliceFile()) expect(Object.keys(SLICE_DOCS)).toContain(entry.slice ?? "");
    });

    test("an entry is a rule, a no_gap row with a reason, or covered by the S12 file (and that row exists there)", async () => {
        const s12 = JSON.parse(await readFile(new URL("../../../../scripts/item-gate/intended-s12.json", import.meta.url), "utf8")) as { differences: { id: string }[] };
        const s12Ids = new Set(s12.differences.map((row) => row.id));
        for (const entry of await readSliceFile()) {
            const kinds = [entry.rule !== undefined, entry.no_gap === true, entry.covered_by !== undefined].filter(Boolean);
            expect(kinds).toHaveLength(1);
            if (entry.no_gap === true) expect((entry.reason ?? "").length).toBeGreaterThan(10);
            if (entry.covered_by !== undefined) expect(s12Ids.has(entry.covered_by)).toBe(true);
        }
    });

    test("N2: every rule holds a value relation; a SKU-only or group-only rule is refused", async () => {
        const rules = (await readSliceFile()).flatMap((entry) => (entry.rule === undefined ? [] : [entry.rule]));
        expect(rules.length).toBe(20);
        for (const rule of rules) expect(rule.relation).toBeDefined();
    });

    test("one rule per mapped class: X1, X2, X3, X4, X6, Y3, Q32, Z1, KA need, and the S12c-2 classes P, R, S (X6 and Y3 once per doc ID they name)", async () => {
        const ids = (await readSliceFile()).filter((entry) => entry.rule !== undefined).map((entry) => entry.id).sort();
        expect(ids).toEqual([
            "forecast/rm-items#ID1-Q32", "forecast/rm-items#ID1-Q32-RECOMMENDATION", "forecast/rm-items#ID1-X6", "forecast/rm-items#ID1-Y3",
            "forecast/rm-items#ID1-Y3-RECOMMENDATION", "forecast/rm-items#ID10", "forecast/rm-items#ID2-Y3", "forecast/rm-items#ID3-X6",
            "forecast/rm-items#ID4-X6", "forecast/rm-items#ID5-R", "forecast/rm-items#ID5-X3", "forecast/rm-items#ID6-X1",
            "forecast/rm-items#ID6-X1-RECOMMENDATION", "forecast/rm-items#ID6-Z1", "forecast/rm-items#ID9", "forecast/rm-items#ID9-RECOMMENDATION",
            "item/release#ID7-X2", "item/release#ID7-X2-ANCHOR-NEED", "item/release#ID7-X2-ANCHOR-RECOMMENDATION", "item/release#ID7-X4",
        ]);
    });

    test("the tool loads the slice file by default, next to the S12 file", async () => {
        const ids = (await loadIntendedFiles([])).map((row) => row.id);
        expect(ids).toContain("ID6-BOM");
        expect(ids).toContain("forecast/rm-items#ID6-X1");
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// Rules. Each case runs compare + the intended rules on small exports: the exact difference of its class leaves the
// report; an unrelated difference of the same SKU stays a GAP.
// ---------------------------------------------------------------------------------------------------------------------

const PERIODS = [[2026, 12], [2027, 1], [2027, 2], [2027, 3]] as const;
const months = <T>(values: readonly T[], field: string) => PERIODS.map(([year, month], index) => ({ year, month, [field]: values[index] }));

type FgInput = { sku: string; gross: number[]; final: number[] };
const fgRow = ({ sku, gross, final }: FgInput): FgResultRow => ({
    sku, monthly: PERIODS.map(([year, month], index) => ({ year, month, base_forecast: gross[index]!, gross_forecast: gross[index]!, final_forecast: final[index]! })),
});

type RmInput = {
    sku: string; need: number[]; total: number; recommendation: number; src?: string; safety?: number; stock?: number; anchor_base?: number; anchor_yield?: number;
    anchor_stock?: number;
    /** The months the row holds (the item's own horizon); the FG forecast keeps all 4. Default 4. */
    months?: number;
    /** `total_need_horizon_effective` of the API row: the months that the total sums (default: every month of the row). */
    total_horizon?: number;
};
const rmRow = (input: RmInput): RmResultRow => ({
    sku: input.sku, total_need: input.total, recommendation_quantity: input.recommendation,
    monthly: PERIODS.slice(0, input.months ?? PERIODS.length).map(([year, month], index) => ({ year, month, effective_need: input.need[index]! })),
    ...(input.src ? { src_type: "RM" as const, src_id: input.src } : {}),
    ...(input.safety !== undefined ? { safety_stock: input.safety } : {}),
    ...(input.stock !== undefined ? { stock: input.stock } : {}),
    ...(input.anchor_base !== undefined ? { anchor_base: input.anchor_base } : {}),
    ...(input.anchor_yield !== undefined ? { anchor_yield: input.anchor_yield } : {}),
    ...(input.anchor_stock !== undefined ? { anchor_stock: input.anchor_stock } : {}),
    ...(input.total_horizon !== undefined ? { total_horizon: input.total_horizon } : {}),
});

const emptyGroups = (): Record<DataGroup, DataRow[]> => Object.fromEntries(DATA_GROUPS.map((group) => [group, []])) as unknown as Record<DataGroup, DataRow[]>;
type Parts = {
    data?: Partial<Record<DataGroup, DataRow[]>>; fg?: FgResultRow[]; fgOthers?: FgResultRow[]; rm?: RmResultRow[]; paired?: string[]; anchors?: AnchorMember[]; openPo?: OpenPoOutstanding[];
    ratios?: RecipeLineRatio[]; countFgStock?: string[]; settings?: ResultExport["settings"];
};
const makeExport = (side: "A" | "B", parts: Parts = {}): GateExport => ({
    side, data: { ...emptyGroups(), ...parts.data },
    ...(parts.openPo ? { open_po_outstanding: parts.openPo } : {}),
    ...(parts.ratios ? { recipe_line_ratios: parts.ratios } : {}),
    ...(side === "A" ? { paired_fg_skus: parts.paired ?? [] } : {}),
    ...(side === "A" && parts.anchors ? { anchor_members: parts.anchors } : {}),
    ...(side === "A" && parts.countFgStock ? { count_fg_stock_skus: parts.countFgStock } : {}),
    results: { fg: parts.fg ?? [], rm: parts.rm ?? [], ...(parts.fgOthers ? { fg_others: parts.fgOthers } : {}), ...(parts.settings ? { settings: parts.settings } : {}) },
});

let intendedRows: IntendedDifference[];
const rows = async () => (intendedRows ??= await loadIntendedFiles([]));
/** The whole path of `compare`: GAPs of the two exports, then the default intended files with the context of the exports. */
async function remaining(a: GateExport, b: GateExport): Promise<Gap[]> {
    return applyIntended(compareExports(a, b), await rows(), buildIntendedContext(a, b)).gaps;
}
const view = (gaps: Gap[]) => gaps.map((gap) => `${gap.group}|${gap.sku}|${gap.period ?? "-"}|${gap.field}|${gap.a}->${gap.b}`);

exec
/bin/zsh -lc "sed -n '500,720p' apps/api/src/test/scripts/item-gate/intended-slices.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
describe("Q32: KT anchor member in RM Issuance mode has need 0 on side B (rm-items ID1)", () => {
    const own = (sku: string, qty: string): DataRow[] => PERIODS.map(([year, month]) => ({ sku, channel: "ONLINE", year, month, qty }));
    // Side A forced the BOM path for the members of the anchor group (anchor_yield is set only for them); side B reads the own issuance.
    const a = () => makeExport("A", {
        rm: [
            rmRow({ sku: "KTB-HOL", src: "id-KTB-HOL", need: [10, 10, 10, 10], total: 40, recommendation: 40, anchor_base: 40, anchor_yield: 144 }),
            rmRow({ sku: "BTL-1", src: "id-BTL-1", need: [5, 5, 5, 5], total: 20, recommendation: 20 }),
        ],
    });
    const b = (issuance: string, need = 0) => makeExport("B", {
        data: { issuance: [...own("KTB-HOL", issuance), ...own("BTL-1", "0.00")] },
        rm: [
            rmRow({ sku: "KTB-HOL", need: [need, need, need, need], total: need * 4, recommendation: need === 0 ? 0 : 1 }),
            rmRow({ sku: "BTL-1", need: [0, 0, 0, 0], total: 0, recommendation: 0 }),
        ],
    });

    // The issuance rows of side B are a compare group of their own (missing_in_a); the test reads only the need and the recommendation.
    const planning = (gaps: Gap[], sku: string) => gaps.filter((gap) => gap.sku === sku && (gap.group === "bom_need" || gap.group === "rm_recommendation"));

    test("removes need, total, and recommendation of an anchor member when side B is 0 and its own issuance is 0", async () => {
        const gaps = await remaining(a(), b("0.00"));
        expect(planning(gaps, "KTB-HOL")).toEqual([]);
    });

    test("keeps a member whose own issuance is above 0", async () => {
        const gaps = await remaining(a(), b("500.00"));
        expect(planning(gaps, "KTB-HOL")).toHaveLength(6);
    });

    test("keeps a SKU that is not an anchor member, and a side B value above 0 of the member", async () => {
        const gaps = await remaining(a(), b("0.00"));
        expect(planning(gaps, "BTL-1")).toHaveLength(6);
        const nonZero = await remaining(a(), b("0.00", 1));
        expect(planning(nonZero, "KTB-HOL").length).toBeGreaterThan(0);
    });
});

describe("Z1: KT recipe line of an anchor member (Q30, rm-items ID6)", () => {
    // Member KTM-1 yields 100 pieces per sheet: the legacy line is 1/100 sheet (0.01); the item line is 1 piece.
    const anchors: AnchorMember[] = [{ sku: "KTM-1", anchor_sku: "KA-1", yield: "100", kg_per_sheet: "0.25" }];
    const a = (quantity: string, sku = "KTM-1") => makeExport("A", { anchors, data: { recipe_lines: [LINE(sku, "KA-1", quantity)] } });
    const b = (quantity: string, sku = "KTM-1") => makeExport("B", { data: { recipe_lines: [{ sku, component_sku: "KA-1", quantity, use_size_calc: false }] } });

    test("removes a line whose side A quantity times the yield is 1 (within the legacy rounding) and whose side B quantity is 1", async () => {
        expect(await remaining(a("0.010000"), b("1.000000"))).toEqual([]);
        // A legacy line rounded to 5 decimals: 1/256 = 0.00390625 stored as 0.00391.
        const rounded = makeExport("A", { anchors: [{ ...anchors[0]!, yield: "256" }], data: { recipe_lines: [LINE("KTM-1", "KA-1", "0.003910")] } });
        expect(await remaining(rounded, b("1.000000"))).toEqual([]);
    });

    test("T8h: removes a corrected line whatever side A holds (KTP-PEL 0.001724 with yield 240) and lists it with both values in the report", async () => {
        const pel = makeExport("A", { anchors: [{ sku: "KTM-1", anchor_sku: "KA-1", yield: "240", kg_per_sheet: "0.25" }], data: { recipe_lines: [LINE("KTM-1", "KA-1", "0.001724")] } });

        const { gaps, applied } = applyIntended(compareExports(pel, b("1.000000")), await rows(), buildIntendedContext(pel, b("1.000000")));

        expect(gaps).toEqual([]);
        const row = applied.find((entry) => entry.id === "forecast/rm-items#ID6-Z1")!;
        expect(row.count).toBe(1);
        expect(row.removed).toEqual([{ sku: "KTM-1", key: "component_sku=KA-1", field: "quantity", a: "0.001724", b: "1" }]);
        const report = renderGapReport({ gaps, applied });
        expect(report).toContain("## Corrected lines (Q30)");
        expect(report).toContain("| KTM-1 | component_sku=KA-1 | quantity | 0.001724 | 1 |");
    });

    test("T8h: keeps a line to another component than the anchor of the member, even with side B quantity 1", async () => {
        const other = makeExport("A", { anchors, data: { recipe_lines: [LINE("KTM-1", "BOX-1", "0.5")] } });
        const otherB = makeExport("B", { data: { recipe_lines: [{ sku: "KTM-1", component_sku: "BOX-1", quantity: "1.000000", use_size_calc: false }] } });
        expect(view(await remaining(other, otherB))).toEqual(["recipe_lines|KTM-1|-|quantity|0.5->1"]);
    });

    test("keeps a side B quantity other than 1, a SKU that is not an anchor member, and an unrelated field of the line", async () => {
        expect(view(await remaining(a("0.010000"), b("2.000000")))).toEqual(["recipe_lines|KTM-1|-|quantity|0.01->2"]);
        expect(view(await remaining(a("0.010000", "FG-9"), b("1.000000", "FG-9")))).toEqual(["recipe_lines|FG-9|-|quantity|0.01->1"]);
        const sizeCalc = makeExport("B", { data: { recipe_lines: [{ sku: "KTM-1", component_sku: "KA-1", quantity: "1.000000", use_size_calc: true }] } });
        expect(view(await remaining(a("0.010000"), sizeCalc))).toEqual(["recipe_lines|KTM-1|-|use_size_calc|false->true"]);
    });
});

describe("KA need from member stock (item/release data.md ID7, rm-items ID3)", () => {
    // Anchor KA-1: 0.25 KG per sheet. Member M1 yields 100 pcs per sheet, M2 yields 200. Cover horizon 3 months, then the member safety (A only), then the rest.
    // M1: gross 1,000 a month, stock A 300, stock B 700 (400 paired RM stock), safety A 100.
    //   A uncovered: 700, 1000, 1000, 1000 -> 7, 10, 10, 10 sheets. B (no safety): allocation of 700: 300, 1000, 1000, 1000 -> 3, 10, 10, 10 sheets.
    // M2: gross 2,000 a month, no stock, no safety: 10 sheets a month on both sides.
    // KA need A = 0.25 x (7 + 10, 20, 20, 20) = 4.25, 5, 5, 5 (total 19.25). KA need B = 3.25, 5, 5, 5 (total 18.25).
    const anchors: AnchorMember[] = [
        { sku: "M1", anchor_sku: "KA-1", yield: "100", kg_per_sheet: "0.25" },
        { sku: "M2", anchor_sku: "KA-1", yield: "200", kg_per_sheet: "0.25" },
    ];
    const gross = (value: number) => [value, value, value, value];
    const fgOthers = [fgRow({ sku: "M1", gross: gross(1000), final: gross(1000) }), fgRow({ sku: "M2", gross: gross(2000), final: gross(2000) })];
    const memberRows = (side: "A" | "B") => [
        rmRow({ sku: "M1", need: gross(1000), total: 4000, recommendation: 0, ...(side === "A" ? { src: "id-M1", safety: 100, stock: 300, anchor_yield: 100 } : { safety: 0, stock: 700 }) }),
        rmRow({ sku: "M2", need: gross(2000), total: 8000, recommendation: 0, ...(side === "A" ? { src: "id-M2", safety: 0, stock: 0, anchor_yield: 200 } : { safety: 0, stock: 0 }) }),
    ];
    const a = (extra: Partial<RmInput> = {}) => makeExport("A", {
        anchors, fgOthers, rm: [...memberRows("A"), rmRow({ sku: "KA-1", src: "id-KA-1", need: [4.25, 5, 5, 5], total: 19.25, recommendation: 16.25, safety: 2, anchor_stock: 5, ...extra })],
    });
    const b = (extra: Partial<RmInput> = {}, memberB = memberRows("B")) => makeExport("B", {
        fgOthers, rm: [...memberB, rmRow({ sku: "KA-1", need: [3.25, 5, 5, 5], total: 18.25, recommendation: 13.25, safety: 0, anchor_stock: 5, ...extra })],
    });

    test("removes the KA need of the month, the total, and the recommendation when each follows from the member stock", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });

    test("keeps a side B need that the member stock does not give, and a side A need that the cover order does not give", async () => {
        expect(view(await remaining(a(), b({ need: [3.3, 5, 5, 5] })))).toEqual(["bom_need|KA-1|2026-12|effective_need|4.25->3.3"]);
        expect(view(await remaining(a({ need: [4.5, 5, 5, 5], total: 19.5 }), b()))).toEqual(
            ["bom_need|KA-1|-|total_need|19.5->18.25", "bom_need|KA-1|2026-12|effective_need|4.5->3.25", "rm_recommendation|KA-1|-|recommendation_quantity|16.25->13.25"].sort(),
        );
    });

    test("keeps a need difference when the member stock difference is missing (the same stock on both sides gives no difference)", async () => {
        const sameStock = memberRows("B");
        sameStock[0] = rmRow({ sku: "M1", need: gross(1000), total: 4000, recommendation: 0, safety: 0, stock: 300 });
        expect(view(await remaining(a(), b({}, sameStock)))).toEqual([
            "bom_need|KA-1|-|total_need|19.25->18.25", "bom_need|KA-1|2026-12|effective_need|4.25->3.25", "rm_recommendation|KA-1|-|recommendation_quantity|16.25->13.25",
        ].sort());
    });

    // T8h: M1 has an open PO of 500 on both sides. Supply A = 300 + 500 = 800, supply B = 700 + 500 = 1,200.
    //   A: M1 uncovered 200, 1000, 1000, 1000 -> 2, 10, 10, 10 sheets (the safety 100 finds no supply left); with M2 12, 20, 20, 20 -> KA 3, 5, 5, 5 (total 18).
    //   B: allocation of 1,200: 0, 800, 1000, 1000 -> 0, 8, 10, 10 sheets; with M2 10, 18, 20, 20 -> KA 2.5, 4.5, 5, 5 (total 17).
    //   Recommendation A = 18 + 2 - 5 = 15; B = 17 + 0 - 5 = 12.
    const withPoA = (quantity = "500") => makeExport("A", { anchors, fgOthers, openPo: [{ sku: "M1", quantity }], rm: [...memberRows("A"), rmRow({ sku: "KA-1", src: "id-KA-1", need: [3, 5, 5, 5], total: 18, recommendation: 15, safety: 2, anchor_stock: 5 })] });
    const withPoB = (quantity = "500", need = [2.5, 4.5, 5, 5]) => makeExport("B", {
        fgOthers, openPo: [{ sku: "M1", quantity }],
        rm: [...memberRows("B"), rmRow({ sku: "KA-1", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: 12, safety: 0, anchor_stock: 5 })],
    });

    test("T8h: removes the KA need and recommendation of a group whose member has an open PO, matched by value on both sides", async () => {
        expect(await remaining(withPoA(), withPoB())).toEqual([]);
    });

    test("T8h: keeps the KA rows when the open PO of the export does not give the side values (a side B PO of 400 instead of 500), or a side B need that it does not give", async () => {
        const wrongPo = (await remaining(withPoA(), withPoB("400"))).filter((gap) => gap.sku === "KA-1");
        expect(wrongPo.length).toBeGreaterThan(0);
        expect(view(await remaining(withPoA(), withPoB("500", [2.6, 4.5, 5, 5])))).toContain("bom_need|KA-1|2026-12|effective_need|3->2.6");
    });

    test("keeps the KA need of a group with a member that has an open PO when the export holds no outstanding quantity (an export made before T8h)", async () => {
        const withPo = makeExport("A", { ...{ anchors, fgOthers }, rm: a().results.rm, data: { open_po_lines: [{ sku: "M1", po_number: "PO-1", ordered_qty: "500.00", cancelled_qty: "0.00", unit_price: "1", src_type: "FG", src_id: null }] } });
        const gaps = (await remaining(withPo, b())).filter((gap) => gap.sku === "KA-1");
        expect(gaps).toHaveLength(3);
    });

    test("keeps a KA that has no anchor group facts, and the recommendation when its total is not explained", async () => {
        const noGroup = makeExport("A", { fgOthers, rm: a().results.rm });
        expect((await remaining(noGroup, b())).length).toBe(3);
        const wrongTotal = b({ total: 19, recommendation: 13.25 });
        expect(view(await remaining(a(), wrongTotal))).toContain("bom_need|KA-1|-|total_need|19.25->19");
        const recommendation = b({ recommendation: 13 });
        expect(view(await remaining(a(), recommendation))).toEqual(["rm_recommendation|KA-1|-|recommendation_quantity|16.25->13"]);
    });
});

// ---------------------------------------------------------------------------------------------------------------------
// S12c-2 T24 (plan note N14): rules for the production clone classes Q35, Q37.
// ---------------------------------------------------------------------------------------------------------------------

const GOOD = (sku: string, qty: string): DataRow => ({ sku, location_id: "wh-1", condition: "GOOD", qty, src_type: "FG", src_id: null });

describe("ID3: one item category per name, case folded (item/release data.md ID3)", () => {
    const rmMaster = (category: string): DataRow => ({ sku: "MB-1", type: "RM", name: "BOTOL", category, unit: "PCS", status: null, is_others: false, deleted: false, src_type: "RM", src_id: "id-MB-1" });
    const a = () => makeExport("A", { data: { master: [rmMaster("BOTOL")] } });
    test("removes a category that differs only in case and spaces", async () => {
        expect(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster(" Botol ")] }) }))).toEqual([]);
    });
    test("keeps a category with another name", async () => {
        expect(view(await remaining(a(), makeExport("B", { data: twin({ master: [rmMaster("Kaca")] }) })))).toEqual(["master|MB-1|-|category|BOTOL->Kaca"]);
    });
});

describe("P: a component of an FG item with Rencanakan Pembelian nets the stock and open PO (rm-items ID9, BR26a)", () => {
    // AT-1 is paired on side A, so side B plans it itself (plan_purchase, BR6). Gross 300 a month, GOOD stock 100, open PO 1000.
    // Side A: final = gross allocated against the stock = 200, 300, 300, 300; BOX-1 need = final + 43 of FG-9.
    // Side B: the BOM allocates the gross against stock + open PO (1100) = 0, 0, 0, 100; BOX-1 need = 43, 43, 43, 143.
    const gross = [300, 300, 300, 300];
    const fgs = () => [fgRow({ sku: "AT-1", gross, final: [200, 300, 300, 300] }), fgRow({ sku: "FG-9", gross: [43, 43, 43, 43], final: [43, 43, 43, 43] })];
    const data = { master: [FG_ACTIVE("AT-1"), FG_ACTIVE("FG-9")], stock: [GOOD("AT-1", "100.00")], recipe_lines: [LINE("AT-1", "BOX-1", "1"), LINE("FG-9", "BOX-1", "1")] };
    const openPo: OpenPoOutstanding[] = [{ sku: "AT-1", quantity: "1000" }];
    const a = () => makeExport("A", {
        paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
        rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1272, safety: 0, stock: 0 })],
    });
    const b = (need = [43, 43, 43, 143], po: OpenPoOutstanding[] | undefined = openPo) => makeExport("B", {
        data: twin(data), fg: fgs(), ...(po ? { openPo: po } : {}),
        rm: [rmRow({ sku: "BOX-1", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: need.reduce((sum, value) => sum + value, 0), safety: 0, stock: 0 })],
    });
    test("removes the need, the total, and the recommendation that the stock and open PO netting gives", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a month that the netting does not give", async () => {
        expect(view(await remaining(a(), b([43, 43, 44, 143])))).toContain("bom_need|BOX-1|2027-02|effective_need|343->44");
    });
    test("ID4: side A covers the need with its QC stock apart; side B counts it in the stock, so A recommendation uses the side B stock", async () => {
        const aQc = makeExport("A", {
            paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
            rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1072, safety: 0, stock: 0 })],
        });
        const bQc = makeExport("B", {
            data: twin(data), fg: fgs(), openPo,
            rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 72, safety: 0, stock: 200 })],
        });
        expect(await remaining(aQc, bQc)).toEqual([]);
        const wrong = makeExport("B", { data: twin(data), fg: fgs(), openPo, rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 80, safety: 0, stock: 200 })] });
        expect(view(await remaining(aQc, wrong))).toEqual(["rm_recommendation|BOX-1|-|recommendation_quantity|1072->80"]);
    });
    test("keeps the rows when side B exports no open PO (the netting cannot be rebuilt)", async () => {
        expect(view(await remaining(a(), b(undefined, [])))).toContain("bom_need|BOX-1|2026-12|effective_need|243->43");
    });
});

describe("R: a paired FG without the stock flag counts its own item stock (rm-items ID5)", () => {
    const a = () => makeExport("A", { paired: ["AT-2"], openPo: [], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [10, 10, 10, 10], total: 40, recommendation: 45, safety: 5, stock: 0 })] });
    const b = (recommendation = 15, safety = 5) => makeExport("B", { openPo: [], rm: [rmRow({ sku: "AT-2", need: [10, 10, 10, 10], total: 40, recommendation, safety, stock: 30 })] });
    test("removes max(0, total + safety - stock - open PO) on each side", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a recommendation that the own stock does not explain", async () => {

exec
/bin/zsh -lc "sed -n '720,850p' apps/api/src/test/scripts/item-gate/intended-slices.test.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
    test("keeps a recommendation that the own stock does not explain", async () => {
        expect(view(await remaining(a(), b(20)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->20"]);
    });
    test("X3 with R: side B plans the item's own gross (total 182) and counts its stock (275)", async () => {
        const fg = fgRow({ sku: "AT-2", gross: [91, 91, 91, 91], final: [0, 0, 0, 0] });
        const a3 = makeExport("A", { paired: ["AT-2"], openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [0, 0, 0, 0], total: 0, recommendation: 43, safety: 43, stock: 0, total_horizon: 2 })] });
        const b3 = (recommendation: number) => makeExport("B", { openPo: [], fg: [fg], rm: [rmRow({ sku: "AT-2", need: [91, 91, 91, 91], total: 182, recommendation, safety: 43, stock: 275, total_horizon: 2 })] });
        expect(view(await remaining(a3, b3(0))).filter((row) => row.startsWith("rm_recommendation"))).toEqual([]);
        expect(view(await remaining(a3, b3(5))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|43->5"]);
    });
    test("keeps the row when the safety differs too", async () => {
        expect(view(await remaining(a(), b(16, 6)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->16"]);
    });
});

describe("S: a paired FG outside ACTIVE and FAVOURITE counts its own issuance in the safety (rm-items ID10, BR24)", () => {
    const master: DataRow = { ...FG_ACTIVE("NL-1"), status: "NEW_LAUNCHING" };
    const issuance: DataRow[] = ([[2026, 9, "0"], [2026, 10, "1"], [2026, 11, "0"]] as const).map(([year, month, qty]) => ({ sku: "NL-1", channel: "ONLINE", year, month, qty, src_type: "FG", src_id: null }));
    const settings = { forecast_method: "MODEL", fg_forecast_active: false, safety_window_months: 3 };
    const a = (status = master) => makeExport("A", { paired: ["NL-1"], openPo: [], data: { master: [status], issuance }, settings, rm: [rmRow({ sku: "NL-1", src: "id-NL-1", need: [0, 0, 0, 0], total: 0, recommendation: 0, safety: 0, stock: 0 })] });
    const b = (safety = 1 / 3, status = master) => makeExport("B", { openPo: [], data: twin({ master: [status], issuance }), settings, rm: [rmRow({ sku: "NL-1", need: [0, 0, 0, 0], total: 0, recommendation: safety, safety, stock: 0 })] });
    test("removes a safety that grows by the own issuance of the window / W", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a safety that the own issuance does not explain", async () => {
        expect(view(await remaining(a(), b(2 / 3)))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.67"]);
    });
    test("keeps the row of an ACTIVE FG (main counts its issuance too)", async () => {
        expect(view(await remaining(a(FG_ACTIVE("NL-1")), b(1 / 3, FG_ACTIVE("NL-1"))))).toEqual(["rm_recommendation|NL-1|-|recommendation_quantity|0->0.33"]);
    });
});

describe("X1 with the MODEL M1 read in FG Forecast mode (rm-items ID6)", () => {
    // M1 read = max(0, final - base x (ratio + add ratio) / 100) = 64.17 - 37.33 x 71.88% = 37.34; round 37 x 1.5 = 55.5. Side A floors: 55.
    const m1 = { model_used: "MODEL", is_actionable: true, safety_stock_ratio: 50, add_ss_ratio: 21.88 };
    const fg = (): FgResultRow => ({
        sku: "FG-1", monthly: PERIODS.map(([year, month], index) => ({
            year, month, base_forecast: index === 0 ? 37.33 : 10, gross_forecast: index === 0 ? 64.17 : 10, final_forecast: index === 0 ? 64.17 : 10,
            ...(index === 0 ? m1 : { model_used: "MODEL", is_actionable: true, safety_stock_ratio: null, add_ss_ratio: null }),
        })),
    });
    const settings = { forecast_method: "MODEL", fg_forecast_active: true, safety_window_months: 4 };
    const data = (stock: DataRow[] = []) => ({ master: [FG_ACTIVE("FG-1")], stock, recipe_lines: [LINE("FG-1", "FO-1", "1.5")] });
    const a = (stock: DataRow[] = []) => makeExport("A", { data: data(stock), settings, fg: [fg()], openPo: [], rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [55, 15, 15, 15], total: 100, recommendation: 100, safety: 0, stock: 0 })] });
    const b = (m1Need = 55.5, stock: DataRow[] = []) => makeExport("B", {
        data: twin(data(stock)), settings, fg: [fg()], openPo: [],
        rm: [rmRow({ sku: "FO-1", need: [m1Need, 15, 15, 15], total: m1Need + 45, recommendation: m1Need + 45, safety: 0, stock: 0 })],
    });
    test("removes the M1 floor difference that the M1 read gives", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps an M1 need that the M1 read does not give", async () => {
        expect(view(await remaining(a(), b(56)))).toContain("bom_need|FO-1|2026-12|effective_need|55->56");
    });
    test("keeps the rows when the FG holds stock (the exported final is after the stock allocation)", async () => {
        const stock = [GOOD("FG-1", "5.00")];
        expect(view(await remaining(a(stock), b(55.5, stock)))).toContain("bom_need|FO-1|2026-12|effective_need|55->55.5");
    });
});

exec
/bin/zsh -lc "sed -n '220,265p' apps/api/src/modules/application/forecast/recipe/recipe-bom.item.shared.ts" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
    const fcSafety = fcSafetyByItem.get(fg.id);
    // rm-model-safety BR1: not Others, and a Model M1 row (not Percentage).
    const modelSafety = !fg.is_others && m1Row !== undefined && m1Row.model_used !== "PERCENTAGE"
      ? resolveModelSafety(m1Row, fcSafety)
      : undefined;
    const scope = context ? resolveSafetyScope(fg.forecast_param?.forecast_group?.id, context) : undefined;
    const safetyAddition = temporaryView || !context || !scope
      ? NO_SAFETY_ADDITION
      : resolveScopedSafetyAddition({
          gate: { isOthers: effectiveIsOthers(fg, m1Row), hasPercentageMonth: hasPercentageMonthWithin(months, fgForecasts, scope.applicationMonths) },
          scope,
          fgCode: fg.sku,
          sales: issuance.map((entry) => entry.actual_sales),
          outletSafetyStock: context.outletSafetyStock,
        });
    const stock = stockByItem.get(fg.id) ?? 0;
    const projected = buildForecastResponse(fg, months, fgForecasts, new Map(), history, stock, safetyAddition);
    // BR3 of rm-model-safety: the M1 read replaces the gross M1 once; the allocation starts from it.
    const gross = projected.monthly_data.map((month, index) => (index === 0 && modelSafety ? modelSafety.m1Read : month.gross_forecast ?? 0));
    // Q31: the open PO of a flagged FG item covers its months in order, after its stock, before the need goes to its components.
    const net = allocateBomForecast(gross, stock + (fg.plan_purchase ? openPoByItem.get(fg.id) ?? 0 : 0));

    // An FG Others has no safety line; a Model M1 row with a non-first month keeps its FC Safety inside M1 only when no model line exists.
    const safetyInsideM1 = !fg.is_others && m1Row !== undefined && m1Row.model_used !== "PERCENTAGE";
    const boosted = temporaryView && !!fcSafety && !!context
      && hasTemporarySafetyBoost(fg.forecast_param?.forecast_group?.id, fg.forecast_param?.forecast_role, context.ranks);
    const safetyPercentage = m1Row?.status === "FINALIZED" && m1Row.safety_percentage_snapshot != null
      ? Number(m1Row.safety_percentage_snapshot) : Number(fg.forecast_param?.safety_percentage ?? 0);
    const percentageSafety = fcSafety && boosted ? boostedSafetyStockQuantity(fcSafety, safetyPercentage) : Number(fcSafety?.safety_stock_quantity ?? 0);
    const safetyLine = fg.is_others ? 0 : modelSafety ? modelSafety.safetyLine : safetyInsideM1 ? 0 : Math.round(percentageSafety);

    if (fg.plan_purchase) {
      // BR5, BR6: the item's own gross forecast and its own safety line.
      const own = accumulator(fg.id);
      gross.forEach((value, index) => { own.monthly[index] = (own.monthly[index] ?? zero()).add(Math.max(0, Math.round(value))); });
      own.safety = own.safety.add(safetyLine);
    }
    const size = fg.size?.size ?? null;
    for (const line of linesByFg.get(fg.id) ?? []) {
      const target = accumulator(line.component_item_id);
      const ratio = lineRatio(line, ratios);
      const quantity = line.quantity.toFixed();
      net.forEach((value, index) => {
        target.monthly[index] = (target.monthly[index] ?? zero()).add(itemBomProduct(value, quantity, ratio, line.use_size_calc, size));
      });
      target.safety = target.safety.add(itemBomProduct(safetyLine, quantity, ratio, line.use_size_calc, size));

codex
**[Likely]** Relasi yang ditambahkan membatasi penghapusan GAP dengan nilai hasil hitung ulang dan contoh GAP yang harus tetap terlihat. Saya sedang memeriksa bahwa rumus dan batas waktu itu sesuai dengan jalur BOM aktual serta kontrak dokumen.
exec
/bin/zsh -lc 'rg -n "Q33|Q34|Q35|Q36|Q37|BR24|BR26a|ID5|ID9|ID10" docs/modules/item/release/README.md docs/modules/forecast/rm-items/README.md docs/plans/2026-12-19-item-s12c2-rehearsal.md' in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
docs/modules/item/release/README.md:5:Status: S12a implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-17-item-s12a.md); branch `feature/item-s12-release`, tier Full): `item:migrate` and `item:gate` (BR1–BR13, BR20, BR21). S12b implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12b.md); [plan](../../../plans/2026-12-18-item-s12b-removal.md), branch `feature/item-s12b-removal`; BR14–BR16, BR18, BR19). S12c-1 implemented, QA PASS 2026-12-18 ([report](../../../qa/2026-12-18-item-s12c1.md); [plan](../../../plans/2026-12-18-item-s12c1-gap-analysis.md), PR #1012): the gate reads the intended differences of every earlier slice, 0 GAP on development clones in both modes ([gap analysis](gap-analysis.md)), and the [runbook](runbook.md) is written. S12c-2 implemented, QA pending ([rehearsal](rehearsal.md); [plan](../../../plans/2026-12-19-item-s12c2-rehearsal.md)): read-only dumps of the three production deployments, 0 GAP in both forecast modes on each after the decisions Q33–Q37 and the gate rules of T24. S12d designed.
docs/modules/item/release/README.md:294:- Q33 (S12c-2 T6): The production server holds three deployments (`mandalika`, `flamboyan`, `performance`) on the same
docs/modules/item/release/README.md:298:- Q34 (S12c-2 T13, `mandalika` dry run, 17 blockers): (a) 8 `SKU_COLLISION` rows (`A10M-CHA`, `A10M-GOR`, `A10M-HOL`,
docs/modules/item/release/README.md:306:- Q35 (S12c-2 T14, `mandalika` gate): (P) production mode, 74 GAP on the components of FG items with "Rencanakan
docs/modules/item/release/README.md:307:  Pembelian" (the 8 new pairs of Q34, GS15-B5, GS15-W): items allocate the gross forecast against the stock and then the
docs/modules/item/release/README.md:308:  open PO before the need goes to the components (rm-items BR26a, `recipe-bom.item.shared.ts:240`); `main` passes the final
docs/modules/item/release/README.md:310:  `count_fg_stock_in_rm_planning` counts its own item stock (rm-items ID5); `main` planned the paired RM with stock 0.
docs/modules/item/release/README.md:312:- Q36 (S12c-2 T13, `performance` dry run, 8 `SKU_COLLISION`: `GB-3ML`, `KT-PP`, `MB100XJ-HM`, `MB100XJ-PM`, `MBC-XJ100M`,
docs/modules/item/release/README.md:313:  `PP-01`, `SP100XJ`, `SPRG-FP100`; each FG recipe is its own RM × 1): → A: Pair them as in Q34 (one item per SKU). Three
docs/modules/item/release/README.md:317:- Q37 (S12c-2 T14, `performance` gate): (O) `GB-3ML`: the FG is Others and its paired RM is not; the item takes Others
docs/modules/item/release/README.md:322:  items count the item's own issuance whatever its status (rm-items BR24), `main` skips the issuance of an FG outside
docs/modules/forecast/rm-items/README.md:135:| ID5 | A paired RM is planned; PS1 counts the paired FG stock (`count_fg_stock_in_rm_planning`) | No paired RM. An FG item with "Rencanakan Pembelian" is planned itself and counts its own stock. Without the stock flag, `main` planned the paired RM with the RM stock only, so the item recommendation drops by its stock (S12c-2 Q35) | User, 2026-12-07 (D14) |
docs/modules/forecast/rm-items/README.md:139:| ID9 | The BOM passes the final forecast of a paired FG to its recipe components | An FG item with "Rencanakan Pembelian" allocates its gross forecast against its stock and then its open PO before its components (BR26a); for example the components of an atomizer bought complete get no need for the months that its stock and open PO cover | User 2026-12-19 (S12c-2 Q35) |
docs/modules/forecast/rm-items/README.md:140:| ID10 | The issuance of an FG outside ACTIVE and FAVOURITE adds nothing to the safety of its paired RM | An FG item counts its own issuance in its safety whatever its status (BR24); for example a NEW_LAUNCHING item with 1 issued in the window gets safety 1 / W | User 2026-12-19 (S12c-2 Q37) |
docs/modules/forecast/rm-items/README.md:179:| BR24 | S3b-2: the usage of an FG item with "Rencanakan Pembelian" = its own item issuance of every channel + its usage as a component (BR23) | User, 2026-12-09 (D8 engine) | service | implemented (S3b-2) |
docs/modules/forecast/rm-items/README.md:182:| BR26a | S12c-1 (user 2026-12-18, Q31): an FG item with "Rencanakan Pembelian" nets its stock and then its open PO, month by month and never below 0, before its need is passed to its recipe components (for example a KT tester with 4,080,000 pieces on order adds no KA need) | User Q31 (item release README) | service | implemented (S12c-1 T8e) |
docs/modules/forecast/rm-items/README.md:220:| AC28 | BR24 | Given FG Forecast inactive and flagged FG item C with issuance 2026-11 = 15 and usage 5 as a component, when the RM run runs, then C usage 2026-11 = 20 | - | service test |
docs/modules/forecast/rm-items/README.md:268:- Q: RM_ENGINE usage of a flagged FG item? → A: its own item issuance plus BOM. Applied: BR24, AC28.
docs/plans/2026-12-19-item-s12c2-rehearsal.md:60:| T24 | be | BE | gate rules (T14 decisions) | `apps/api/scripts/item-gate/export-results.ts`, `apps/api/scripts/item-gate/intended-relations.ts`, `apps/api/scripts/item-gate/intended-s12.json`, `apps/api/scripts/item-gate/intended-slices.json`, `apps/api/scripts/item-gate/intended.ts`, `apps/api/src/test/scripts/item-gate/`, `docs/modules/forecast/rm-items/README.md` (Intended differences rows), `docs/modules/item/release/data.md` §8 | `backend-testing` | – | Q35, Q37 (N14): tests fail first, then pass, one removed case and one kept case per rule: P (BR26a), R (ID5 own stock), S (own issuance outside ACTIVE and FAVOURITE), ID3 (category case merge), X1 with the MODEL M1 read (new export fields); the completeness test of `intended-slices.test.ts` passes with the new doc rows; `bun run --cwd apps/api test src/test/scripts/item-gate/`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions` | T14 |
docs/plans/2026-12-19-item-s12c2-rehearsal.md:118:- N13: Three deployments (user 2026-12-19, Q33). T6 dumps all three in one production session. T7–T15 run once per
docs/plans/2026-12-19-item-s12c2-rehearsal.md:130:- N14: T24 rules (decisions Q35, Q37; investigation records in the ledger). P: a component of a flagged FG item (side B
docs/plans/2026-12-19-item-s12c2-rehearsal.md:192:| decision | T6 | user | `ab7467a0b` | deployment scope (Q33) | – | all three deployments, in the order mandalika, flamboyan, performance (N13) |
docs/plans/2026-12-19-item-s12c2-rehearsal.md:194:| review-PLAN | r4–r6 | codex:gpt-6-luna high | `675c2d1e3` → `e9ef4d6da` | amendment Q33 | r4 REVISE 2 medium, r5 REVISE 1 medium, r6 APPROVED | `docs/reviews/2026-12-19-item-s12c2-plan-r{4,5}.md`; r6 record in the next commit |
docs/plans/2026-12-19-item-s12c2-rehearsal.md:195:| task | T7–T12 mandalika | claude:claude-opus-5-5 | `e9ef4d6da` | clones, side A (`origin/main` `3a20e5205`), migrate deploy (36, 0.96 s), dry run (17 blockers), Q34 pairs (main endpoint, both clones), mapping 9 rows, apply (1.42 s, 57/57 totals OK), second apply refused, gate both modes | – | production mode 74 GAP, RM Issuance 3 GAP → Q35 intended (rules in T15) |
docs/plans/2026-12-19-item-s12c2-rehearsal.md:198:| task | T7–T12 performance | claude:claude-opus-5-5 | – | 8 SKU collisions → Q36 pairs (unit PCS for 3, same SQL on both clones), apply (0.50 s, 53/53 OK) | – | production mode 35 GAP, RM Issuance 14 GAP; classes under investigation |
docs/plans/2026-12-19-item-s12c2-rehearsal.md:203:| task | T18 | claude:claude-opus-5-5 | `08f52be74` | links; check:workflow; completeness test | 0 | `rehearsal.md` new; runbook §2 (step 1a data steps Q34, Q36, Q37; one mapping file per deployment; Q30 note), §6 (L575, settings), §7 (rehearsal Rollout note, mandalika Others note); README, gap-analysis, slices-todo, PRD row (Next: QA) |

exec
/bin/zsh -lc "sed -n '294,326p' docs/modules/item/release/README.md" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
- Q33 (S12c-2 T6): The production server holds three deployments (`mandalika`, `flamboyan`, `performance`) on the same
  `main` build. Which ones does the rehearsal cover? → A: All three, one at a time, in that order; each gets its own dump,
  dry run, mapping file, apply, and gate run; release 1 may be decided per deployment (user 2026-12-19). Applied: plan
  S12c-2 N13.
- Q34 (S12c-2 T13, `mandalika` dry run, 17 blockers): (a) 8 `SKU_COLLISION` rows (`A10M-CHA`, `A10M-GOR`, `A10M-HOL`,
  `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`, `PB15-HS`): the RM is the same product as the FG? → A: Yes, an FG
  that is also used as RM (user). The mapping file cannot create a pair. The rehearsal pairs them on both clones with
  the `main` endpoint `POST /inventory/fg/:slug/paired-rm` (mode `EXISTING`) before the migrations (plan N8 choice 2);
  the runbook adds the step "pair these 8 SKUs in the old system before the window". (b) 2 `SKU_MISSING`: the RM
  "FRAGRANCE OIL LADY BOSS" in Trash → `FO-LAD-OLD`; "KERTAS 2ML FEELING GOOD EXTRAIT DE PARFUM" → `PB2E-FEE-JJX`.
  (c) 3 `SUPPLIER_NO_PREFERRED`: each item has one supplier; it becomes the preferred supplier. (d) 4
  `SUPPLIER_LEAD_TIME_INVALID` (lead time 0): empty (`-`); the planner sets it later in the item master (user 2026-12-19).
- Q35 (S12c-2 T14, `mandalika` gate): (P) production mode, 74 GAP on the components of FG items with "Rencanakan
  Pembelian" (the 8 new pairs of Q34, GS15-B5, GS15-W): items allocate the gross forecast against the stock and then the
  open PO before the need goes to the components (rm-items BR26a, `recipe-bom.item.shared.ts:240`); `main` passes the final
  forecast. (R) RM Issuance mode, 3 GAP (`A10M-HOL-EX`, `A10M-UNS`, `GS15-B`): a paired FG without
  `count_fg_stock_in_rm_planning` counts its own item stock (rm-items ID5); `main` planned the paired RM with stock 0.
  Intended? → A: Both intended; the gate gets one value rule per class (user 2026-12-19). Applied: plan S12c-2 T15.
- Q36 (S12c-2 T13, `performance` dry run, 8 `SKU_COLLISION`: `GB-3ML`, `KT-PP`, `MB100XJ-HM`, `MB100XJ-PM`, `MBC-XJ100M`,
  `PP-01`, `SP100XJ`, `SPRG-FP100`; each FG recipe is its own RM × 1): → A: Pair them as in Q34 (one item per SKU). Three
  differ in unit (`GB-3ML` FG ML / RM CC, `KT-PP` and `PP-01` FG PCS / RM CC): set PCS on both sides first, because `main`
  refuses a pair with two units (`pair-invariant.shared.ts:32`) (user 2026-12-19). The rehearsal runs the same unit SQL on
  both clones, then the `main` pair endpoint; the runbook adds "set the unit, then pair" before the window.
- Q37 (S12c-2 T14, `performance` gate): (O) `GB-3ML`: the FG is Others and its paired RM is not; the item takes Others
  from the FG, so its safety is the usage average × `safety_percentage` 0 = 0 (recommendation 1670.67 on `main`, 1245 on
  items). → A: Data fix: bottles and bought materials are not Others; remove the Others flag of every paired FG whose RM
  is not Others in `performance` (17 FG) before the window (user 2026-12-19). No gate rule. The `mandalika` pairs of this
  shape (73, mostly KT testers) stay as they are (Q28) and give no GAP. (S) `PP60ABS-URB`: a paired FG in NEW_LAUNCHING;
  items count the item's own issuance whatever its status (rm-items BR24), `main` skips the issuance of an FG outside
  ACTIVE and FAVOURITE (safety 0 → 0.33). → A: Intended; the gate gets a value rule (user 2026-12-19). Also decided
  without a new question: `master.category` case merge is data.md ID3 (Q8), and the BOM need rows with MODEL M1 are
  rm-items ID6 (X1); both get a gate rule. Applied: plan S12c-2 T15.
- ASSUMPTION A1: A soft-deleted FG or RM becomes an item in Trash (BR1), so its history rows keep an owner. The

exec
/bin/zsh -lc "nl -ba apps/api/scripts/item-gate/intended-relations.ts | sed -n '388,424p'" in /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s12c2-rehearsal
 succeeded in 0ms:
   388	function pairedOwnStockRecommendation(gap: Gap, facts: RelationFacts): boolean {
   389	    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
   390	    if (!facts.pairedFg.has(gap.sku) || facts.countFgStock.has(gap.sku)) return false;
   391	    const a = facts.rmA.get(gap.sku);
   392	    const b = facts.rmB.get(gap.sku);
   393	    if (a === undefined || b === undefined || a.total === null || b.total === null || a.safety === undefined || b.safety === undefined) return false;
   394	    if (!close(a.safety, b.safety) || a.stock === b.stock) return false;
   395	    if (normalizeValue(a.total) !== normalizeValue(b.total) && !ownGrossTotals(gap.sku, a, b, facts)) return false;
   396	    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
   397	    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
   398	    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);
   399	}
   400	
   401	/**
   402	 * S (T24, rm-items ID10, BR24): a paired FG whose side A status is neither ACTIVE nor FAVOURITE. Side A skipped its FG issuance (the self line of an
   403	 * FG outside the BOM statuses); side B counts the item's own issuance. B safety - A safety = the side B issuance of the W months before the first
   404	 * planning month / W (W = the safety window of the side B settings). Totals and stock are equal; each recommendation is recommendationOf of its side.
   405	 */
   406	function ownIssuanceSafety(gap: Gap, facts: RelationFacts): boolean {
   407	    if (gap.group !== "rm_recommendation" || gap.field !== "recommendation_quantity" || gap.kind !== "changed") return false;
   408	    const status = facts.statusA.get(gap.sku);
   409	    if (!facts.pairedFg.has(gap.sku) || status === undefined || status === "ACTIVE" || status === "FAVOURITE" || facts.othersB.get(gap.sku) === true) return false;
   410	    const a = facts.rmA.get(gap.sku);
   411	    const b = facts.rmB.get(gap.sku);
   412	    const window = facts.settingsB?.safety_window_months;
   413	    if (a === undefined || b === undefined || window === undefined || b.firstPeriod === undefined || a.safety === undefined || b.safety === undefined) return false;
   414	    if (a.total === null || b.total === null || normalizeValue(a.total) !== normalizeValue(b.total) || a.stock !== b.stock) return false;
   415	    const [year, month] = b.firstPeriod.split("-").map(Number) as [number, number];
   416	    let issued = 0;
   417	    for (let back = 1; back <= window; back += 1) {
   418	        const index = year * 12 + (month - 1) - back;
   419	        issued += facts.issuanceB.get(gap.sku)?.get(periodOf(Math.floor(index / 12), (index % 12) + 1)) ?? 0;
   420	    }
   421	    if (!close(b.safety - a.safety, issued / window)) return false;
   422	    const expectedA = recommendationOf(a, facts.openPoA, gap.sku);
   423	    const expectedB = recommendationOf(b, facts.openPoB, gap.sku);
   424	    return expectedA !== null && expectedB !== null && equals(gap.a, expectedA) && equals(gap.b, expectedB);

codex
Verdict: REVISE  
Summary: **[Likely]** Relasi R mencocokkan rekomendasi dengan stok yang dilaporkan pada hasil RM, tetapi tidak membuktikan stok itu cocok dengan ekspor stok item. Karena itu, GAP yang disebabkan nilai stok RM yang keliru dapat terhapus.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/scripts/item-gate/intended-relations.ts:394
  evidence: Relasi hanya memastikan `a.stock !== b.stock`, lalu menghitung rekomendasi dari nilai stok pada kedua baris RM. Padahal `stockB` berisi stok GOOD item hasil ekspor dan tidak dipakai di relasi ini. Tes R juga hanya mempertahankan rekomendasi yang salah, bukan stok RM yang tidak cocok dengan stok item.
  fix: Pastikan stok side B pada baris RM cocok dengan stok GOOD item yang diekspor sebelum menerima relasi R. Tambahkan tes yang mempertahankan GAP ketika kedua nilai rekomendasi cocok dengan baris RM, tetapi stok RM side B tidak cocok dengan ekspor stok item.

Coverage: Slice lengkap; versi terkini `intended-relations.ts`, `export-results.ts`, `intended.ts`, serta tes relasi dan kelengkapan slice; aturan P, R, S, ID3, X1/M1; dokumen Q33–Q37, ID5, ID9, ID10, T24, dan N14.  
Limitations: Slice lain di luar bagian 6 tidak diperiksa. Tes tidak dijalankan sesuai instruksi.
```

## Dispositions

| Slice / ID | Severity | Disposition |
|---|---|---|
| s1 F1 | medium | Accepted: an actionable M1 row with a ratio and no `add_ss_ratio` key refuses (null stays 0). Test added |
| s1 F2 | medium | Rejected: the export lists every GOOD stock row and every outstanding open PO of a flagged item; a missing row means 0 by the export contract (`export-data.ts` reads them all). An export without the open PO field refuses (`openPoB === undefined`) |
| s3 F1 | medium | Accepted: the side B stock fallback is removed. Side A subtracts its exported Di QC (`in_qc_quantity`, new export field `in_qc`) as `main` does (`rm-planning.read.shared.ts:167-177`). Tests: removed with in_qc, kept without it |
| s5 F1 | low | Accepted: the test passes `null` and exports no open PO field |
| s6 F1 | medium | Accepted: rule R checks the side B row stock against the exported GOOD item stock. Test added |

Fix commit `5cb8b1120`; gate rerun on the three production clones: 0 GAP in all 6 runs. Candidate lessons: none new (the review findings are relation precision, covered by N2).
