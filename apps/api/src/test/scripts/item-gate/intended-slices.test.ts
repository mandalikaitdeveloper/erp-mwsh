import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { compareExports, type Gap } from "../../../../scripts/item-gate/compare.js";
import { DATA_GROUPS, type AnchorMember, type DataGroup, type CarriedOnlyStock, type DataRow, type OpenPoOutstanding, type RecipeLineRatio } from "../../../../scripts/item-gate/export-data.js";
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
        expect(rules.length).toBe(21);
        for (const rule of rules) expect(rule.relation).toBeDefined();
    });

    test("one rule per mapped class: X1, X2, X3, X4, X6, Y3, Q32, Z1, KA need, and the S12c-2 classes P, R, S, C (X6 and Y3 once per doc ID they name)", async () => {
        const ids = (await readSliceFile()).filter((entry) => entry.rule !== undefined).map((entry) => entry.id).sort();
        expect(ids).toEqual([
            "forecast/rm-items#ID1-Q32", "forecast/rm-items#ID1-Q32-RECOMMENDATION", "forecast/rm-items#ID1-X6", "forecast/rm-items#ID1-Y3",
            "forecast/rm-items#ID1-Y3-RECOMMENDATION", "forecast/rm-items#ID10", "forecast/rm-items#ID11", "forecast/rm-items#ID2-Y3", "forecast/rm-items#ID3-X6",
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
    /** T24 r1: side A "Di QC" (GOOD and HOLD in QC) of the API row. */
    in_qc?: number;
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
    ...(input.in_qc !== undefined ? { in_qc: input.in_qc } : {}),
    ...(input.total_horizon !== undefined ? { total_horizon: input.total_horizon } : {}),
});

const emptyGroups = (): Record<DataGroup, DataRow[]> => Object.fromEntries(DATA_GROUPS.map((group) => [group, []])) as unknown as Record<DataGroup, DataRow[]>;
type Parts = {
    data?: Partial<Record<DataGroup, DataRow[]>>; fg?: FgResultRow[]; fgOthers?: FgResultRow[]; rm?: RmResultRow[]; paired?: string[]; anchors?: AnchorMember[]; openPo?: OpenPoOutstanding[];
    ratios?: RecipeLineRatio[]; countFgStock?: string[]; carriedOnly?: CarriedOnlyStock[]; settings?: ResultExport["settings"];
};
const makeExport = (side: "A" | "B", parts: Parts = {}): GateExport => ({
    side, data: { ...emptyGroups(), ...parts.data },
    ...(parts.openPo ? { open_po_outstanding: parts.openPo } : {}),
    ...(parts.ratios ? { recipe_line_ratios: parts.ratios } : {}),
    ...(side === "A" ? { paired_fg_skus: parts.paired ?? [] } : {}),
    ...(side === "A" && parts.anchors ? { anchor_members: parts.anchors } : {}),
    ...(side === "A" && parts.carriedOnly ? { carried_only_stock: parts.carriedOnly } : {}),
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

const FG_ACTIVE = (sku: string): DataRow => ({ sku, type: "FG", name: sku, category: "EDP", unit: "PCS", status: "ACTIVE", is_others: false, deleted: false, src_type: "FG", src_id: null });
const LINE = (sku: string, component: string, quantity: string, extra: DataRow = {}): DataRow => ({
    sku, component_sku: component, quantity, use_size_calc: false, src_type: "FG", src_id: null, component_src_type: "RM", component_src_id: `id-${component}`, ...extra,
});

/** The side B twin of side A rows: the same values without the source columns of side A (Q2). */
const SOURCE_COLUMNS = ["src_type", "src_id", "component_src_type", "component_src_id"];
const twin = (data: Partial<Record<DataGroup, DataRow[]>>): Partial<Record<DataGroup, DataRow[]>> =>
    Object.fromEntries(Object.entries(data).map(([group, groupRows]) => [group, groupRows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !SOURCE_COLUMNS.includes(key))))]));

describe("X1: whole-unit floor of recipe lines (rm-items ID6)", () => {
    const data = { master: [FG_ACTIVE("FG-1"), FG_ACTIVE("FG-2")], recipe_lines: [LINE("FG-1", "FO-1", "0.4"), LINE("FG-2", "FO-1", "0.1")] };
    // Final forecast of the two recipe item FGs per month (the same on both sides). A floors each line: floor(F1 x 0.4) + floor(F2 x 0.1) = 5635 every month.
    // B keeps the decimals: F1 x 0.4 + F2 x 0.1 = 5635.2, 5635.4, 5636.1, 5635.8 (total 22542.5).
    const finals = { "FG-1": [14088, 14088, 14087, 14087], "FG-2": [0, 2, 13, 10] };
    const forecast = () => (Object.entries(finals) as [string, number[]][]).map(([sku, final]) => fgRow({ sku, gross: final, final }));
    const a = (extra: Partial<RmInput> = {}, fg = forecast()) => makeExport("A", { data, fg, rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [5635, 5635, 5635, 5635], total: 22540, recommendation: 26440, safety: 4000, stock: 100, ...extra })] });
    const b = (extra: Partial<RmInput> = {}, fg = forecast()) => makeExport("B", { data: twin(data), fg, rm: [rmRow({ sku: "FO-1", need: [5635.2, 5635.4, 5636.1, 5635.8], total: 22542.5, recommendation: 26442.9, safety: 4000.4, stock: 100, ...extra })] });

    test("removes a side B value that is the unfloored recipe lines of the forecast, per month, in total, and in the recommendation", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });

    test("keeps a same-field difference inside the old bound that is not the rounding (month, total, recommendation)", async () => {
        const month = await remaining(a(), b({ need: [5635.9, 5635.4, 5636.1, 5635.8] }));
        expect(view(month)).toEqual(["bom_need|FO-1|2026-12|effective_need|5635->5635.9"]);
        const total = await remaining(a(), b({ total: 22543 }));
        // The recommendation rebuilds from the exported total of the row, so a wrong total keeps its recommendation GAP, too.
        expect(view(total)).toEqual(["bom_need|FO-1|-|total_need|22540->22543", "rm_recommendation|FO-1|-|recommendation_quantity|26440->26442.9"]);
        const recommendation = await remaining(a(), b({ recommendation: 26443 }));
        expect(view(recommendation)).toEqual(["rm_recommendation|FO-1|-|recommendation_quantity|26440->26443"]);
    });

    test("keeps a value when the forecast of a recipe line FG is missing or side A is not the floor of the forecast", async () => {
        expect(await remaining(a({}, []), b({}, []))).toHaveLength(6);
        const notFloor = await remaining(a({ need: [5634, 5635, 5635, 5635], total: 22539, recommendation: 26439 }), b());
        expect(view(notFloor)).toContain("bom_need|FO-1|2026-12|effective_need|5634->5635.2");
    });

    test("keeps B below A, a fractional A, a difference at the bound, and an SKU with no recipe line", async () => {
        const below = await remaining(a(), b({ need: [5634.9, 5635.4, 5636.1, 5635.8] }));
        expect(view(below)).toEqual(["bom_need|FO-1|2026-12|effective_need|5635->5634.9"]);
        const fractional = await remaining(a({ need: [5635.5, 5635, 5635, 5635] }), b({ need: [5635.9, 5635.4, 5636.1, 5635.8] }));
        expect(view(fractional)).toContain("bom_need|FO-1|2026-12|effective_need|5635.5->5635.9");
        const atBound = await remaining(a(), b({ need: [5637, 5635.4, 5636.1, 5635.8] })); // L = 2 lines, n = 1 month: bound 2
        expect(view(atBound)).toEqual(["bom_need|FO-1|2026-12|effective_need|5635->5637"]);
        const noLines = await remaining(
            makeExport("A", { rm: [rmRow({ sku: "RM-9", src: "id-RM-9", need: [10, 10, 10, 10], total: 40, recommendation: 40 })] }),
            makeExport("B", { rm: [rmRow({ sku: "RM-9", need: [10.2, 10, 10, 10], total: 40, recommendation: 40 })] }),
        );
        expect(noLines).toHaveLength(1);
    });

    test("the recommendation nets the open PO of an RM with no FG (side A names it by RM id); a wrong netted value stays a GAP", async () => {
        const open = (recommendationA: number, recommendationB: number) => [
            makeExport("A", { data, fg: forecast(), openPo: [{ sku: "FO-1", quantity: "300", src_type: "RM", src_id: "id-FO-1" }], rm: a({ recommendation: recommendationA }).results.rm }),
            makeExport("B", { data: twin(data), fg: forecast(), openPo: [{ sku: "FO-1", quantity: "300" }], rm: b({ recommendation: recommendationB }).results.rm }),
        ] as const;
        expect(await remaining(...open(26140, 26142.9))).toEqual([]);
        expect(view(await remaining(...open(26140, 26143)))).toEqual(["rm_recommendation|FO-1|-|recommendation_quantity|26140->26143"]);
    });

    test("an unrelated difference of the same SKU stays a GAP", async () => {
        const gaps = await remaining(
            makeExport("A", { data: { ...data, suppliers: [{ sku: "FO-1", supplier_code: "S1", unit_price: "100", src_type: "RM", src_id: "id-FO-1" }] }, fg: forecast(), rm: a().results.rm }),
            makeExport("B", { data: { ...twin(data), suppliers: [{ sku: "FO-1", supplier_code: "S1", unit_price: "120" }] }, fg: forecast(), rm: b().results.rm }),
        );
        expect(view(gaps)).toEqual(["suppliers|FO-1|-|unit_price|100->120"]);
    });
});

describe("X1 with the line unit ratio (rm-items ID6, d1-F2)", () => {
    // Side B holds the quantity in the line unit; the API multiplies it by the ratio to the item unit (lineRatio, itemBomProduct). Side A has no line unit.
    // Item-unit quantity 0.4 per FG: floor(14088 x 0.4) = 5635 (exact 5635.2), floor(14087 x 0.4) = 5634 (exact 5634.8).
    const finals = { "FG-1": [14088, 14088, 14087, 14087] };
    const forecast = () => (Object.entries(finals) as [string, number[]][]).map(([sku, final]) => fgRow({ sku, gross: final, final }));
    // The raw line quantity differs between the sides (a recipe_lines GAP of its own): this group looks at the need and recommendation GAPs only.
    const needGaps = async (left: GateExport, right: GateExport) => (await remaining(left, right)).filter((gap) => gap.group !== "recipe_lines");
    const dataA = { master: [FG_ACTIVE("FG-1")], recipe_lines: [LINE("FG-1", "FO-1", "0.4")] };
    // Side B names each recipe line by its id (`line_id`); the ratio export carries the same id.
    const dataB = (quantity: string) => ({ master: [FG_ACTIVE("FG-1")], recipe_lines: [LINE("FG-1", "FO-1", quantity, { line_id: "line-1" })] });
    const a = () => makeExport("A", { data: dataA, fg: forecast(), rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [5635, 5635, 5634, 5634], total: 22538, recommendation: 26438, safety: 4000, stock: 100 })] });
    const b = (quantity: string, ratios: RecipeLineRatio[], extra: Partial<RmInput> = {}) => makeExport("B", {
        data: twin(dataB(quantity)), fg: forecast(), ratios,
        rm: [rmRow({ sku: "FO-1", need: [5635.2, 5635.2, 5634.8, 5634.8], total: 22540, recommendation: 26440, safety: 4000, stock: 100, ...extra })],
    });

    test("applies the ratio of a converted unit: quantity 0.05 with ratio 8 is 0.4 of the item unit", async () => {
        expect(await needGaps(a(), b("0.05", [{ line_id: "line-1", sku: "FG-1", component_sku: "FO-1", n: "8", d: "1" }]))).toEqual([]);
    });

    test("applies a fractional ratio: quantity 1 with ratio 2/5 is 0.4 of the item unit", async () => {
        expect(await needGaps(a(), b("1", [{ line_id: "line-1", sku: "FG-1", component_sku: "FO-1", n: "2", d: "5" }]))).toEqual([]);
    });

    describe("two lines of one recipe and component pair with different units", () => {
        // Side A holds two lines of 0.4 each. Side B: line-1 is 0.05 in a unit of ratio 8; line-2 is 1 in a unit of ratio 2/5. Each line is 0.4 of the item unit.
        const dataTwoA = { master: [FG_ACTIVE("FG-1")], recipe_lines: [LINE("FG-1", "FO-1", "0.4"), LINE("FG-1", "FO-1", "0.4")] };
        const lineRows = [LINE("FG-1", "FO-1", "0.05", { line_id: "line-1" }), LINE("FG-1", "FO-1", "1", { line_id: "line-2" })];
        const ratioRows: RecipeLineRatio[] = [
            { line_id: "line-1", sku: "FG-1", component_sku: "FO-1", n: "8", d: "1" },
            { line_id: "line-2", sku: "FG-1", component_sku: "FO-1", n: "2", d: "5" },
        ];
        const aTwo = () => makeExport("A", {
            data: dataTwoA, fg: forecast(),
            rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [11270, 11270, 11268, 11268], total: 45076, recommendation: 48976, safety: 4000, stock: 100 })],
        });
        const bTwo = (ratios: RecipeLineRatio[], lines: DataRow[] = lineRows) => makeExport("B", {
            data: twin({ master: [FG_ACTIVE("FG-1")], recipe_lines: lines }), fg: forecast(), ratios,
            rm: [rmRow({ sku: "FO-1", need: [11270.4, 11270.4, 11269.6, 11269.6], total: 45080, recommendation: 48980, safety: 4000, stock: 100 })],
        });

        test("matches each ratio to its own line, whatever the order of the ratio rows", async () => {
            expect(await needGaps(aTwo(), bTwo(ratioRows))).toEqual([]);
            expect(await needGaps(aTwo(), bTwo([...ratioRows].reverse()))).toEqual([]);
            expect(await needGaps(aTwo(), bTwo(ratioRows, [...lineRows].reverse()))).toEqual([]);
        });

        test("a line with no listed ratio keeps ratio 1 while its twin line has a ratio", async () => {
            const lines = [LINE("FG-1", "FO-1", "0.05", { line_id: "line-1" }), LINE("FG-1", "FO-1", "0.4", { line_id: "line-2" })];
            expect(await needGaps(aTwo(), bTwo([ratioRows[0]!], lines))).toEqual([]);
        });
    });

    test("without the exported ratio the raw quantity is used, so the converted line stays a GAP", async () => {
        const gaps = await needGaps(a(), b("0.05", []));
        expect(gaps.length).toBeGreaterThan(0);
    });

    test("a wrong B value stays a GAP even with a ratio", async () => {
        const gaps = await needGaps(a(), b("0.05", [{ line_id: "line-1", sku: "FG-1", component_sku: "FO-1", n: "8", d: "1" }], { need: [5635.9, 5635.2, 5634.8, 5634.8], total: 22540.7, recommendation: 26440.7 }));
        expect(view(gaps)).toContain("bom_need|FO-1|2026-12|effective_need|5635->5635.9");
    });
});

describe("X1 with the FG size: a use_size_calc line (rm-items ID6, rung 6 of the gate)", () => {
    // The same numbers as the X1 group above: quantity 0.004 x size 100 = 0.4 and 0.001 x 100 = 0.1 per unit. Side A multiplies by the size before
    // the whole-unit floor of the line (recipe-bom.utils.ts); side B keeps the exact product.
    const sized = (sku: string, size: number | null): DataRow => ({ ...FG_ACTIVE(sku), size });
    const dataFor = (size: number | null = 100) => ({
        master: [sized("FG-1", size), sized("FG-2", size)],
        recipe_lines: [LINE("FG-1", "FO-1", "0.004", { use_size_calc: true }), LINE("FG-2", "FO-1", "0.001", { use_size_calc: true })],
    });
    const finals = { "FG-1": [14088, 14088, 14087, 14087], "FG-2": [0, 2, 13, 10] };
    const forecast = () => (Object.entries(finals) as [string, number[]][]).map(([sku, final]) => fgRow({ sku, gross: final, final }));
    const a = (data = dataFor(), extra: Partial<RmInput> = {}) => makeExport("A", { data, fg: forecast(), rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [5635, 5635, 5635, 5635], total: 22540, recommendation: 26440, safety: 4000, stock: 100, ...extra })] });
    const b = (data = dataFor(), extra: Partial<RmInput> = {}) => makeExport("B", { data: twin(data), fg: forecast(), rm: [rmRow({ sku: "FO-1", need: [5635.2, 5635.4, 5636.1, 5635.8], total: 22542.5, recommendation: 26442.9, safety: 4000.4, stock: 100, ...extra })] });

    test("removes a size line that is the floor on side A and the exact product on side B, per month, in total over 4 months, and in the recommendation", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });

    test("keeps a wrong same-field value inside the old bound (month, total, recommendation)", async () => {
        expect(view(await remaining(a(), b(dataFor(), { need: [5635.9, 5635.4, 5636.1, 5635.8] })))).toEqual(["bom_need|FO-1|2026-12|effective_need|5635->5635.9"]);
        expect(view(await remaining(a(), b(dataFor(), { total: 22543 })))).toEqual(["bom_need|FO-1|-|total_need|22540->22543", "rm_recommendation|FO-1|-|recommendation_quantity|26440->26442.9"]);
        expect(view(await remaining(a(), b(dataFor(), { recommendation: 26443 })))).toEqual(["rm_recommendation|FO-1|-|recommendation_quantity|26440->26443"]);
    });

    test("sums the real month count of the item row, not the 4 months of the forecast (3-month row)", async () => {
        // The row of the component holds 3 months while the FG forecast holds 4: need and total follow the first 3 months, the recommendation the 3-month total.
        const three = { months: 3 };
        const ok = await remaining(
            a(dataFor(), { ...three, need: [5635, 5635, 5635, 0], total: 16905, recommendation: 20805 }),
            b(dataFor(), { ...three, need: [5635.2, 5635.4, 5636.1, 0], total: 16906.7, recommendation: 20807.1 }),
        );
        expect(ok).toEqual([]);
        const wrong = await remaining(
            a(dataFor(), { ...three, need: [5635, 5635, 5635, 0], total: 16905, recommendation: 20805 }),
            b(dataFor(), { ...three, need: [5635.2, 5635.4, 5636.1, 0], total: 16907, recommendation: 20807.1 }),
        );
        expect(view(wrong)).toEqual(["bom_need|FO-1|-|total_need|16905->16907", "rm_recommendation|FO-1|-|recommendation_quantity|20805->20807.1"]);
    });

    test("the total and the recommendation follow the item's total horizon of 3 months while the row holds 4 months", async () => {
        // total horizon 3: A = 5635 x 3, B = 5635.2 + 5635.4 + 5636.1; the 4th month stays in the monthly list only.
        const horizon = { total_horizon: 3 };
        const ok = await remaining(
            a(dataFor(), { ...horizon, total: 16905, recommendation: 20805 }),
            b(dataFor(), { ...horizon, total: 16906.7, recommendation: 20807.1 }),
        );
        expect(ok).toEqual([]);
        const wrong = await remaining(
            a(dataFor(), { ...horizon, total: 16905, recommendation: 20805 }),
            b(dataFor(), { ...horizon, total: 22542.5, recommendation: 20807.1 }), // the 4-month total is not the 3-month horizon
        );
        expect(view(wrong)).toEqual(["bom_need|FO-1|-|total_need|16905->22542.5", "rm_recommendation|FO-1|-|recommendation_quantity|20805->20807.1"]);
    });

    test("ignores a line of a DISCONTINUE FG that has no forecast on either side (it is not planned, so it adds 0)", async () => {
        const base = dataFor();
        const withDiscontinued = {
            master: [...base.master, { ...sized("FG-3", 100), status: "DISCONTINUE" }],
            recipe_lines: [...base.recipe_lines, LINE("FG-3", "FO-1", "0.004", { use_size_calc: true })],
        };
        expect(await remaining(a(withDiscontinued), b(withDiscontinued))).toEqual([]);
        // A line of an active FG that lost its forecast on side B only is not ignored.
        const onlyA = makeExport("B", { data: twin(withDiscontinued), fg: forecast().slice(0, 1), rm: b().results.rm });
        expect((await remaining(a(withDiscontinued), onlyA)).length).toBeGreaterThan(0);
    });

    test("keeps the GAPs when the size of a line FG is missing or the side A value ignores the size", async () => {
        expect(await remaining(a(dataFor(null)), b(dataFor(null)))).toHaveLength(6);
        const ignored = await remaining(a(dataFor(), { need: [5634, 5635, 5635, 5635], total: 22539, recommendation: 26439 }), b());
        expect(view(ignored)).toContain("bom_need|FO-1|2026-12|effective_need|5634->5635.2");
    });
});

describe("X3: own gross forecast of a paired FG item (rm-items ID5)", () => {
    const fgA = fgRow({ sku: "GS-1", gross: [156, 166, 213, 165], final: [99, 166, 213, 165] });
    const a = (need = [99, 166, 213, 165], total = 643) => makeExport("A", { paired: ["GS-1"], fg: [fgA], rm: [rmRow({ sku: "GS-1", src: "id-GS-1", need, total, recommendation: 0 })] });
    const b = (need = [156, 166, 213, 165], total = 700) => makeExport("B", { fg: [fgA], rm: [rmRow({ sku: "GS-1", need, total, recommendation: 0 })] });

    test("removes need A = round(final A) and need B = round(gross A), per month and in total", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });

    test("keeps another B value, a SKU that is not paired, and an unrelated field of the paired SKU", async () => {
        expect(view(await remaining(a(), b([157, 166, 213, 165], 701)))).toEqual([
            "bom_need|GS-1|-|total_need|643->701", "bom_need|GS-1|2026-12|effective_need|99->157",
        ].sort());
        const notPaired = makeExport("A", { fg: [fgA], rm: [rmRow({ sku: "GS-1", src: "id-GS-1", need: [99, 166, 213, 165], total: 643, recommendation: 0 })] });
        expect(await remaining(notPaired, b())).toHaveLength(2);
        const recommendation = makeExport("B", { fg: [fgA], rm: [rmRow({ sku: "GS-1", need: [156, 166, 213, 165], total: 700, recommendation: 9 })] });
        expect(view(await remaining(a(), recommendation))).toEqual(["rm_recommendation|GS-1|-|recommendation_quantity|0->9"]);
    });

    test("reads the gross and final forecast of an Others FG from the Others export", async () => {
        const others = fgRow({ sku: "KEM-CAN", gross: [22000, 22000, 22000, 22000], final: [0, 17201, 22000, 22000] });
        const aOthers = makeExport("A", { paired: ["KEM-CAN"], fgOthers: [others], rm: [rmRow({ sku: "KEM-CAN", src: "id-KEM-CAN", need: [0, 17201, 22000, 22000], total: 61201, recommendation: 0 })] });
        const bOthers = makeExport("B", { fgOthers: [others], rm: [rmRow({ sku: "KEM-CAN", need: [22000, 22000, 22000, 22000], total: 88000, recommendation: 0 })] });
        expect(await remaining(aOthers, bOthers)).toEqual([]);
        const withoutOthers = makeExport("A", { paired: ["KEM-CAN"], rm: aOthers.results.rm });
        expect(await remaining(withoutOthers, bOthers)).toHaveLength(3);
    });
});

describe("X2: paired RM stock in the FG item stock (item/release data.md ID7)", () => {
    // Stock 649 (49 FG + 600 paired RM), GOOD. Gross 156, 166.08, 213.71, 165.34: the stock covers the first three months.
    const gross = [156, 166.08, 213.71, 165.34];
    const stock = (qty: string, condition = "GOOD"): DataRow => ({ sku: "GS-2", location_id: "wh-1", condition, qty, src_type: "FG", src_id: null });
    const stockData = { stock: [stock("649.00"), stock("10.00", "REJECT")] };
    const a = (finals = [107, 166.08, 213.71, 165.34]) => makeExport("A", { paired: ["GS-2"], data: stockData, fg: [fgRow({ sku: "GS-2", gross, final: finals })] });
    const b = (finals = [0, 0, 0, 52.13], grossB = gross) => makeExport("B", { data: twin(stockData), fg: [fgRow({ sku: "GS-2", gross: grossB, final: finals })] });

    test("removes a side B final forecast that equals the allocation of the gross forecast against the merged GOOD stock", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });

    test("keeps another B value, a SKU that is not paired, and a gross forecast difference of the same SKU", async () => {
        expect(view(await remaining(a(), b([0, 0, 0, 60])))).toEqual(["fg_forecast|GS-2|2027-03|final_forecast|165.34->60"]);
        const notPaired = makeExport("A", { data: stockData, fg: a().results.fg });
        expect(await remaining(notPaired, b())).toHaveLength(4);
        const grossGap = await remaining(a(), b([0, 0, 0, 52.13], [157, 166.08, 213.71, 165.34]));
        expect(view(grossGap)).toContain("fg_forecast|GS-2|2026-12|gross_forecast|156->157");
    });
});

describe("X4: a component follows the paired allocation change (item/release data.md ID7)", () => {
    const gross = [156, 166.08, 213.71, 165.34];
    const stock: DataRow = { sku: "GS-2", location_id: "wh-1", condition: "GOOD", qty: "649.00", src_type: "FG", src_id: null };
    const fgs = (finalPaired: number[], finalPlain = [43, 43, 43, 43]) => [fgRow({ sku: "GS-2", gross, final: finalPaired }), fgRow({ sku: "FG-9", gross: [43, 43, 43, 43], final: finalPlain })];
    const data = { master: [FG_ACTIVE("GS-2"), FG_ACTIVE("FG-9")], stock: [stock], recipe_lines: [LINE("GS-2", "KEM-GIF", "1"), LINE("FG-9", "KEM-GIF", "1")] };
    const a = () => makeExport("A", {
        paired: ["GS-2"], data, fg: fgs([107, 166.08, 213.71, 165.34]),
        rm: [rmRow({ sku: "KEM-GIF", src: "id-KEM-GIF", need: [150, 209 /* 166 + 43 */, 257 /* 214 + 43 */, 208 /* 165 + 43 */], total: 824, recommendation: 0 })],
    });
    const b = (need = [43, 43, 43, 95 /* round(52.13) + 43 */]) => makeExport("B", { data: twin(data), fg: fgs([0, 0, 0, 52.13]), rm: [rmRow({ sku: "KEM-GIF", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: 0 })] });

    test("removes need A = sum of the line FG finals of side A and need B = sum of the finals of side B", async () => {
        const gaps = await remaining(a(), b());
        expect(gaps.filter((gap) => gap.sku === "KEM-GIF")).toEqual([]);
    });

    test("keeps a B need that is not the sum of the side B finals", async () => {
        const gaps = await remaining(a(), b([44, 43, 43, 95]));
        expect(view(gaps.filter((gap) => gap.sku === "KEM-GIF"))).toContain("bom_need|KEM-GIF|2026-12|effective_need|150->44");
    });

    test("keeps the need when an FG line that is not paired changed its final", async () => {
        const changed = makeExport("B", { data: twin(data), fg: fgs([0, 0, 0, 52.13], [40, 43, 43, 43]), rm: [rmRow({ sku: "KEM-GIF", need: [40, 43, 43, 95], total: 221, recommendation: 0 })] });
        const gaps = await remaining(a(), changed);
        expect(view(gaps.filter((gap) => gap.group === "bom_need"))).toContain("bom_need|KEM-GIF|2026-12|effective_need|150->40");
    });
});

describe("X6: recommendation of a Kertas Tester member (rm-items ID1, ID3, ID4)", () => {
    // KTB-HOL: base 74,089, yield 144 pcs per sheet: A = 515 sheets x 144 = 74,160. B = base - (safety A - safety B) - (stock B - stock A).
    const member = (sku: string, extra: Partial<RmInput>): RmInput => ({ sku, need: [1, 1, 1, 1], total: 4, recommendation: 0, ...extra });
    const a = (recommendation = 74160) => makeExport("A", {
        rm: [
            rmRow(member("KTB-HOL", { src: "id-KTB-HOL", recommendation, safety: 5938, stock: 3099, anchor_base: 74089, anchor_yield: 144 })),
            rmRow(member("KTP-ROM", { src: "id-KTP-ROM", recommendation: 1000, safety: 500, stock: 100, anchor_base: 1000, anchor_yield: 10 })),
        ],
    });
    const b = (recommendation = 58991) => makeExport("B", {
        rm: [
            rmRow(member("KTB-HOL", { recommendation, safety: 0, stock: 12259 })),
            rmRow(member("KTP-ROM", { recommendation: 0, safety: 0, stock: 2100 })),
        ],
    });

    test("removes A = whole sheets of the base and B = base less the safety and the stock differences, never below 0", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });

    test("keeps another side B value and another side A value", async () => {
        expect(view(await remaining(a(), b(59000)))).toEqual(["rm_recommendation|KTB-HOL|-|recommendation_quantity|74160->59000"]);
        expect(view(await remaining(a(74100), b()))).toEqual(["rm_recommendation|KTB-HOL|-|recommendation_quantity|74100->58991"]);
    });

    test("an unrelated need difference of the same SKU stays a GAP", async () => {
        const changed = makeExport("B", { rm: [rmRow(member("KTB-HOL", { recommendation: 58991, safety: 0, stock: 12259, need: [2, 1, 1, 1], total: 5 })), b().results.rm[1]!] });
        expect(view(await remaining(a(), changed))).toEqual(["bom_need|KTB-HOL|-|total_need|4->5", "bom_need|KTB-HOL|2026-12|effective_need|1->2"].sort());
    });
});

describe("Y3: Kertas Absorb need is 0 on side B (rm-items ID1, ID2)", () => {
    const kt = (qty: string): DataRow[] => PERIODS.map(([year, month]) => ({ sku: "KT-1", channel: "ONLINE", year, month, qty }));
    const aRows = () => [
        rmRow({ sku: "KA-1", src: "id-KA-1", need: [140.7, 161.23, 150, 150], total: 602, recommendation: 700 }),
        rmRow({ sku: "KA-2", src: "id-KA-2", need: [5, 5, 5, 5], total: 20, recommendation: 20 }),
    ];
    const bRows = (nonZero = false) => [
        rmRow({ sku: "KA-1", need: nonZero ? [1, 1, 1, 1] : [0, 0, 0, 0], total: nonZero ? 4 : 0, recommendation: 0 }),
        rmRow({ sku: "KA-2", need: [0, 0, 0, 0], total: 0, recommendation: 0 }),
    ];
    const b = (issuance: string, nonZero = false) => makeExport("B", {
        data: { recipe_lines: [{ sku: "KT-1", component_sku: "KA-1", quantity: "0.006944", use_size_calc: false }], issuance: kt(issuance) }, rm: bRows(nonZero),
    });

    test("removes need and recommendation of 0 on side B when the issuance of the recipe items makes the need 0", async () => {
        const gaps = await remaining(makeExport("A", { rm: aRows() }), b("0.00"));
        expect(gaps.filter((gap) => gap.sku === "KA-1")).toEqual([]);
    });

    test("keeps a SKU with no recipe line, and a 0 that the issuance does not explain", async () => {
        const gaps = await remaining(makeExport("A", { rm: aRows() }), b("0.00"));
        expect(gaps.filter((gap) => gap.sku === "KA-2")).toHaveLength(6);
        const unexplained = await remaining(makeExport("A", { rm: aRows() }), b("500.00"));
        expect(unexplained.filter((gap) => gap.sku === "KA-1")).toHaveLength(6);
    });

    test("keeps a non-zero side B value of the same SKU", async () => {
        const gaps = await remaining(makeExport("A", { rm: aRows() }), b("0.00", true));
        expect(gaps.filter((gap) => gap.sku === "KA-1").length).toBeGreaterThan(0);
    });
    test("AC44 (S12e BR27): a component that is no Kertas Absorb anchor keeps its GAP, also with no issuance of its recipe items", async () => {
        const a = makeExport("A", { rm: [rmRow({ sku: "PB10M-GP", src: "id-PB10M-GP", need: [2160, 6629, 8357, 7690], total: 24836, recommendation: 900 })] });
        const bSide = makeExport("B", {
            data: { recipe_lines: [{ sku: "KT-1", component_sku: "PB10M-GP", quantity: "1", use_size_calc: false }], issuance: kt("0.00") },
            rm: [rmRow({ sku: "PB10M-GP", need: [0, 0, 0, 0], total: 0, recommendation: 0 })],
        });

        const gaps = await remaining(a, bSide);

        expect(gaps.filter((gap) => gap.sku === "PB10M-GP").length).toBeGreaterThan(0);
    });
});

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
    const b = (need = [43, 43, 43, 143], po: OpenPoOutstanding[] | null = openPo) => makeExport("B", {
        data: twin(data), fg: fgs(), ...(po ? { openPo: po } : {}),
        rm: [rmRow({ sku: "BOX-1", need, total: need.reduce((sum, value) => sum + value, 0), recommendation: need.reduce((sum, value) => sum + value, 0), safety: 0, stock: 0 })],
    });
    test("removes the need, the total, and the recommendation that the stock and open PO netting gives", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a month that the netting does not give", async () => {
        expect(view(await remaining(a(), b([43, 43, 44, 143])))).toContain("bom_need|BOX-1|2027-02|effective_need|343->44");
    });
    test("ID4: side A covers the need with its QC stock apart (in_qc); side B counts it in the stock", async () => {
        const aWith = (inQc?: number) => makeExport("A", {
            paired: ["AT-1"], data, fg: fgs(), openPo: [{ sku: "AT-1", quantity: "1000", src_type: "FG", src_id: null }],
            rm: [rmRow({ sku: "BOX-1", src: "id-BOX-1", need: [243, 343, 343, 343], total: 1272, recommendation: 1072, safety: 0, stock: 0, ...(inQc !== undefined ? { in_qc: inQc } : {}) })],
        });
        const aQc = aWith(200);
        const bQc = makeExport("B", {
            data: twin(data), fg: fgs(), openPo,
            rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 72, safety: 0, stock: 200 })],
        });
        expect(await remaining(aQc, bQc)).toEqual([]);
        const wrong = makeExport("B", { data: twin(data), fg: fgs(), openPo, rm: [rmRow({ sku: "BOX-1", need: [43, 43, 43, 143], total: 272, recommendation: 80, safety: 0, stock: 200 })] });
        expect(view(await remaining(aQc, wrong))).toEqual(["rm_recommendation|BOX-1|-|recommendation_quantity|1072->80"]);
        // Without the exported "Di QC" of side A, the larger side B stock alone explains nothing.
        expect(view(await remaining(aWith(), bQc))).toEqual(["rm_recommendation|BOX-1|-|recommendation_quantity|1072->72"]);
    });
    test("keeps the rows when side B exports no open PO (the netting cannot be rebuilt)", async () => {
        expect(view(await remaining(a(), b(undefined, null)))).toContain("bom_need|BOX-1|2026-12|effective_need|243->43");
    });
});

describe("R: a paired FG without the stock flag counts its own item stock (rm-items ID5)", () => {
    const a = () => makeExport("A", { paired: ["AT-2"], openPo: [], data: { stock: [GOOD("AT-2", "30.00")] }, rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [10, 10, 10, 10], total: 40, recommendation: 45, safety: 5, stock: 0 })] });
    const b = (recommendation = 15, safety = 5, itemStock = "30.00") => makeExport("B", { openPo: [], data: twin({ stock: [GOOD("AT-2", itemStock)] }), rm: [rmRow({ sku: "AT-2", need: [10, 10, 10, 10], total: 40, recommendation, safety, stock: 30 })] });
    test("removes max(0, total + safety - stock - open PO) on each side", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("keeps a recommendation that the own stock does not explain", async () => {
        expect(view(await remaining(a(), b(20)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->20"]);
    });
    test("X3 with R: side B plans the item's own gross (total 182) and counts its stock (275)", async () => {
        const fg = fgRow({ sku: "AT-2", gross: [91, 91, 91, 91], final: [0, 0, 0, 0] });
        const a3 = makeExport("A", { paired: ["AT-2"], openPo: [], fg: [fg], data: { stock: [GOOD("AT-2", "275.00")] }, rm: [rmRow({ sku: "AT-2", src: "id-AT-2", need: [0, 0, 0, 0], total: 0, recommendation: 43, safety: 43, stock: 0, total_horizon: 2 })] });
        const b3 = (recommendation: number) => makeExport("B", { openPo: [], fg: [fg], data: twin({ stock: [GOOD("AT-2", "275.00")] }), rm: [rmRow({ sku: "AT-2", need: [91, 91, 91, 91], total: 182, recommendation, safety: 43, stock: 275, total_horizon: 2 })] });
        expect(view(await remaining(a3, b3(0))).filter((row) => row.startsWith("rm_recommendation"))).toEqual([]);
        expect(view(await remaining(a3, b3(5))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|43->5"]);
    });
    test("keeps the row when the RM row stock is not the exported item stock", async () => {
        expect(view(await remaining(a(), b(15, 5, "25.00"))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->15"]);
    });
    test("keeps the row when the safety differs too", async () => {
        expect(view(await remaining(a(), b(16, 6)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->16"]);
    });
    test("keeps a recommendation that is off by 0.01 (review F: the tolerance covers the .xx5 boundary only)", async () => {
        expect(view(await remaining(a(), b(15.01)))).toEqual(["rm_recommendation|AT-2|-|recommendation_quantity|45->15.01"]);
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

describe("C: RM planning counts the carried stock balance (rm-items ID11, BR9, Q38)", () => {
    // BTL-1 is an unpaired RM. Side A saw no current-month stock row (stock 0); side B counts the carried balance 30, all of it in keys with no row in the cutover month.
    const carried = (qty = "30.00"): CarriedOnlyStock[] => [{ sku: "BTL-1", src_type: "RM", src_id: "id-BTL-1", qty }];
    const a = (parts: { carriedOnly?: CarriedOnlyStock[] | null; openPo?: OpenPoOutstanding[]; recommendation?: number } = {}) => makeExport("A", {
        openPo: parts.openPo ?? [], ...(parts.carriedOnly === null ? {} : { carriedOnly: parts.carriedOnly ?? carried() }),
        data: { stock: [GOOD("BTL-1", "30.00")] }, rm: [rmRow({ sku: "BTL-1", src: "id-BTL-1", need: [10, 10, 10, 10], total: 40, recommendation: parts.recommendation ?? 45, safety: 5, stock: 0 })],
    });
    const b = (recommendation = 15, itemStock = "30.00", stock = 30) => makeExport("B", { openPo: [], data: twin({ stock: [GOOD("BTL-1", itemStock)] }), rm: [rmRow({ sku: "BTL-1", need: [10, 10, 10, 10], total: 40, recommendation, safety: 5, stock })] });
    test("removes max(0, total + safety - stock - open PO) on each side, without a paired FG", async () => {
        expect(await remaining(a(), b())).toEqual([]);
    });
    test("a value at the .xx5 boundary obeys the relation whatever the float sum order (mandalika FO-FEE: 31478 + 7792.925 - 8627 - 20000)", async () => {
        const aEdge = makeExport("A", { openPo: [{ sku: "FO-FEE", quantity: "20000", src_type: "RM", src_id: "id-FO-FEE" }], data: { stock: [GOOD("FO-FEE", "29604.00")] },
            carriedOnly: [{ sku: "FO-FEE", src_type: "RM", src_id: "id-FO-FEE", qty: "20977.00" }],
            rm: [rmRow({ sku: "FO-FEE", src: "id-FO-FEE", need: [7870, 7870, 7869, 7869], total: 31478, recommendation: 10643.925, safety: 7792.924999999999, stock: 8627 })] });
        const bEdge = makeExport("B", { openPo: [{ sku: "FO-FEE", quantity: "20000" }], data: twin({ stock: [GOOD("FO-FEE", "29604.00")] }),
            rm: [rmRow({ sku: "FO-FEE", need: [7870, 7870, 7869, 7869], total: 31478, recommendation: 0, safety: 7792.924999999999, stock: 29604 })] });
        expect(await remaining(aEdge, bEdge)).toEqual([]);
    });
    test("keeps a recommendation that the carried stock does not explain", async () => {
        expect(view(await remaining(a(), b(20)))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|45->20"]);
    });
    test("keeps a recommendation that is off by 0.01 (review F: the tolerance covers the .xx5 boundary only)", async () => {
        expect(view(await remaining(a(), b(15.01)))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|45->15.01"]);
    });
    test("keeps the row when the RM row stock is not the exported item stock", async () => {
        expect(view(await remaining(a(), b(15, "25.00"))).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|45->15"]);
    });
    test("keeps the row when side B stock is not larger than side A stock", async () => {
        const sameStock = makeExport("A", { openPo: [], carriedOnly: carried(), data: { stock: [GOOD("BTL-1", "30.00")] }, rm: [rmRow({ sku: "BTL-1", src: "id-BTL-1", need: [10, 10, 10, 10], total: 40, recommendation: 15, safety: 5, stock: 30 })] });
        expect(view(await remaining(sameStock, b(20)))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|15->20"]);
    });
    test("keeps the GAP when the open PO differs by 0.01 (review r4: factor checks are exact to the cent)", async () => {
        const aPo = a({ openPo: [{ sku: "BTL-1", quantity: "10.00", src_type: "RM", src_id: "id-BTL-1" }], recommendation: 35 });
        const bPo = makeExport("B", { openPo: [{ sku: "BTL-1", quantity: "10.01" }], data: twin({ stock: [GOOD("BTL-1", "30.00")] }), rm: [rmRow({ sku: "BTL-1", need: [10, 10, 10, 10], total: 40, recommendation: 4.99, safety: 5, stock: 30 })] });
        expect(view(await remaining(aPo, bPo)).filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|35->4.99"]);
    });
    test("keeps the GAP when the carried-only stock is off by 0.01 (review r4)", async () => {
        const gaps = view(await remaining(a({ carriedOnly: carried("29.99") }), b()));
        expect(gaps.filter((row) => row.startsWith("rm_recommendation"))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|45->15"]);
    });
    test("keeps the GAP when the open PO differs between the sides (the recommendation change is not the carried stock)", async () => {
        // A: max(0, 40 + 5 - 0 - 100) = 0. B: 15. Each side matches its own formula, but the open PO is not equal.
        const openPoA: OpenPoOutstanding[] = [{ sku: "BTL-1", quantity: "100", src_type: "RM", src_id: "id-BTL-1" }];
        expect(view(await remaining(a({ openPo: openPoA, recommendation: 0 }), b()))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|0->15"]);
    });
    test("keeps the GAP when the stock gain is larger than the carried-only stock", async () => {
        expect(view(await remaining(a({ carriedOnly: carried("10.00") }), b()))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|45->15"]);
    });
    test("keeps the GAP when the SKU has no carried-only row", async () => {
        expect(view(await remaining(a({ carriedOnly: [] }), b()))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|45->15"]);
    });
    test("keeps the GAP when the export has no carried-only field", async () => {
        expect(view(await remaining(a({ carriedOnly: null }), b()))).toEqual(["rm_recommendation|BTL-1|-|recommendation_quantity|45->15"]);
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
    test("keeps the rows when the export lacks the additional ratio of an actionable M1 row (an export without the field)", async () => {
        const noAdd = (): FgResultRow => {
            const row = fg();
            const { add_ss_ratio: _dropped, ...first } = row.monthly[0]!;
            return { ...row, monthly: [first, ...row.monthly.slice(1)] };
        };
        const aNo = makeExport("A", { data: data(), settings, fg: [noAdd()], openPo: [], rm: [rmRow({ sku: "FO-1", src: "id-FO-1", need: [55, 15, 15, 15], total: 100, recommendation: 100, safety: 0, stock: 0 })] });
        const bNo = makeExport("B", { data: twin(data()), settings, fg: [noAdd()], openPo: [], rm: [rmRow({ sku: "FO-1", need: [55.5, 15, 15, 15], total: 100.5, recommendation: 100.5, safety: 0, stock: 0 })] });
        expect(view(await remaining(aNo, bNo))).toContain("bom_need|FO-1|2026-12|effective_need|55->55.5");
    });
    test("keeps the rows when the FG holds stock (the exported final is after the stock allocation)", async () => {
        const stock = [GOOD("FG-1", "5.00")];
        expect(view(await remaining(a(stock), b(55.5, stock)))).toContain("bom_need|FO-1|2026-12|effective_need|55->55.5");
    });
});
