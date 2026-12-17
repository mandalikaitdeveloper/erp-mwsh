import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ArgsError, parseCompareArgs } from "../../../../scripts/item-gate/args.js";
import { compareExports, type Gap } from "../../../../scripts/item-gate/compare.js";
import { applyIntended, loadIntendedFiles, parseIntended, selfLineContributions } from "../../../../scripts/item-gate/intended.js";
import { renderGapReport } from "../../../../scripts/item-gate/gap-report.js";
import { buildMapping } from "../../../../scripts/item-gate/mapping.js";
import type { MappingRow } from "../../../../scripts/item-migration/mapping-file.js";
import { formatRunStateLine, main, type GateExport } from "../../../../scripts/item-gate/index.js";
import { DATA_GROUPS, type DataGroup, type DataRow } from "../../../../scripts/item-gate/export-data.js";

// Side A rows carry their source (Q2). `FG_SRC` is an FG row (a paired RM row is one too); `RM_SRC` an unpaired RM row.
const FG_SRC: DataRow = { src_type: "FG", src_id: null };
const RM_SRC = (id: string): DataRow => ({ src_type: "RM", src_id: id });
const mapRow = (kind: MappingRow["kind"], source_type: MappingRow["source_type"], source_code: string, value: string): MappingRow => ({ line: 2, kind, source_type, source_code, value });
const skuMappingOf = (rows: MappingRow[]) => buildMapping(rows).skuMapping;

const emptyGroups = (): Record<DataGroup, DataRow[]> => ({
    master: [], stock: [], issuance: [], recipe_lines: [], suppliers: [], open_po_lines: [], work_orders: [],
});

const makeExport = (side: "A" | "B", data: Partial<Record<DataGroup, DataRow[]>> = {}, results: Partial<GateExport["results"]> = {}): GateExport => ({
    side, data: { ...emptyGroups(), ...data }, results: { fg: [], rm: [], ...results },
});

// One row per data group (the equal case); each case below changes one value (the GAP case).
const ROWS: Record<DataGroup, DataRow> = {
    master: { sku: "GOR-30", type: "FG", name: "Gorgeous", category: "EDP", unit: "PCS", status: "ACTIVE", gender: "UNISEX", size: 30, min_stock: null, is_others: false, deleted: false },
    stock: { sku: "GOR-30", location_id: "gfg-bdg", condition: "GOOD", qty: "12.00" },
    issuance: { sku: "GOR-30", channel: "ONLINE", year: 2027, month: 1, qty: "5.00" },
    recipe_lines: { sku: "GOR-30", component_sku: "RM-001", quantity: "0.500000", use_size_calc: true },
    suppliers: { sku: "RM-001", supplier_code: "SUP-1", unit_price: "100.0000", currency: "IDR", min_buy: "1.00", lead_time: 7, is_preferred: true },
    open_po_lines: { sku: "RM-001", po_number: "PO-1", ordered_qty: "10.00", cancelled_qty: "0.00", unit_price: "100.0000" },
    work_orders: { sku: "RM-001", year: 2027, month: 1, quantity: "3.00", status: "OPEN", source: "MANUAL" },
};
const CHANGED_FIELD: Record<DataGroup, { field: string; value: string | number | boolean }> = {
    master: { field: "name", value: "Gorgeous 2" },
    stock: { field: "qty", value: "11.00" },
    issuance: { field: "qty", value: "6.00" },
    recipe_lines: { field: "quantity", value: "0.600000" },
    suppliers: { field: "unit_price", value: "110.0000" },
    open_po_lines: { field: "ordered_qty", value: "11.00" },
    work_orders: { field: "quantity", value: "4.00" },
};

describe("AC30: equal data gives no GAP", () => {
    test("GOR-30 GOOD 12 at gfg-bdg on both sides gives no GAP for that row", () => {
        const a = makeExport("A", { stock: [ROWS.stock] });
        const b = makeExport("B", { stock: [{ ...ROWS.stock }] });
        expect(compareExports(a, b)).toEqual([]);
    });

    for (const group of DATA_GROUPS) {
        test(`${group}: equal rows give no GAP`, () => {
            expect(compareExports(makeExport("A", { [group]: [ROWS[group]] }), makeExport("B", { [group]: [{ ...ROWS[group] }] }))).toEqual([]);
        });

        test(`${group}: one changed value gives one GAP naming the group and the field`, () => {
            const { field, value } = CHANGED_FIELD[group];
            const gaps = compareExports(makeExport("A", { [group]: [ROWS[group]] }), makeExport("B", { [group]: [{ ...ROWS[group], [field]: value }] }));
            expect(gaps).toHaveLength(1);
            expect(gaps[0]).toMatchObject({ group, field, kind: "changed", sku: ROWS[group].sku as string });
            expect(gaps[0]!.a).not.toBe(gaps[0]!.b);
        });

        test(`${group}: a row only on side B and a row only on side A each give one GAP`, () => {
            const onlyA = compareExports(makeExport("A", { [group]: [ROWS[group]] }), makeExport("B"));
            const onlyB = compareExports(makeExport("A"), makeExport("B", { [group]: [ROWS[group]] }));
            expect(onlyA.map((gap) => gap.kind)).toEqual(["missing_in_b"]);
            expect(onlyB.map((gap) => gap.kind)).toEqual(["missing_in_a"]);
        });
    }

    test("numeric text compares by value: 12 equals 12.00, and a real change stays a GAP", () => {
        const a = makeExport("A", { stock: [{ ...ROWS.stock, qty: "12.50" }] });
        expect(compareExports(a, makeExport("B", { stock: [{ ...ROWS.stock, qty: "12.5" }] }))).toEqual([]);
        expect(compareExports(a, makeExport("B", { stock: [{ ...ROWS.stock, qty: "12.51" }] }))).toHaveLength(1);
    });

    test("two lines with one key pair by order and a missing second line is one GAP", () => {
        const line = (qty: string): DataRow => ({ ...ROWS.open_po_lines, ordered_qty: qty });
        const gaps = compareExports(makeExport("A", { open_po_lines: [line("1.00"), line("2.00")] }), makeExport("B", { open_po_lines: [line("1.00")] }));
        expect(gaps).toHaveLength(1);
        expect(gaps[0]!.kind).toBe("missing_in_b");
    });
});

const fgResult = (sku: string, final: number | null, month = 1) => ({
    sku, monthly: [{ month, year: 2027, base_forecast: 100, gross_forecast: 100, final_forecast: final }],
});
const rmResult = (sku: string, need: number, recommendation: number | null, total = need) => ({
    sku, total_need: total, recommendation_quantity: recommendation, monthly: [{ month: 1, year: 2027, effective_need: need }],
});

describe("AC31: result kinds", () => {
    test("FG Forecast 95 on side B and 100 on side A for GOR-30 in 2027-01 gives one GAP", () => {
        const gaps = compareExports(makeExport("A", {}, { fg: [fgResult("GOR-30", 100)] }), makeExport("B", {}, { fg: [fgResult("GOR-30", 95)] }));
        expect(gaps).toHaveLength(1);
        expect(gaps[0]).toMatchObject({ group: "fg_forecast", sku: "GOR-30", period: "2027-01", field: "final_forecast", a: "100", b: "95", kind: "changed" });
    });

    test("fg_forecast: equal gives no GAP; a missing month is a GAP", () => {
        expect(compareExports(makeExport("A", {}, { fg: [fgResult("GOR-30", 100)] }), makeExport("B", {}, { fg: [fgResult("GOR-30", 100)] }))).toEqual([]);
        const gaps = compareExports(makeExport("A", {}, { fg: [fgResult("GOR-30", 100, 2)] }), makeExport("B", {}, { fg: [fgResult("GOR-30", 100, 1)] }));
        expect(gaps.map((gap) => gap.kind).sort()).toEqual(["missing_in_a", "missing_in_b"]);
    });

    test("bom_need: equal gives no GAP; a changed monthly need is one GAP", () => {
        expect(compareExports(makeExport("A", {}, { rm: [rmResult("RM-001", 3, 5)] }), makeExport("B", {}, { rm: [rmResult("RM-001", 3, 5)] }))).toEqual([]);
        const gaps = compareExports(makeExport("A", {}, { rm: [rmResult("RM-001", 3, 5, 3)] }), makeExport("B", {}, { rm: [rmResult("RM-001", 4, 5, 3)] }));
        expect(gaps).toHaveLength(1);
        expect(gaps[0]).toMatchObject({ group: "bom_need", sku: "RM-001", period: "2027-01", field: "effective_need", a: "3", b: "4" });
    });

    test("rm_recommendation: equal gives no GAP; a changed recommendation is one GAP without a month", () => {
        expect(compareExports(makeExport("A", {}, { rm: [rmResult("RM-001", 3, 5)] }), makeExport("B", {}, { rm: [rmResult("RM-001", 3, 5)] }))).toEqual([]);
        const gaps = compareExports(makeExport("A", {}, { rm: [rmResult("RM-001", 3, 5)] }), makeExport("B", {}, { rm: [rmResult("RM-001", 3, 6)] }));
        expect(gaps).toHaveLength(1);
        expect(gaps[0]).toMatchObject({ group: "rm_recommendation", sku: "RM-001", period: null, field: "recommendation_quantity", a: "5", b: "6" });
    });

    test("a result SKU only on one side is a GAP", () => {
        const gaps = compareExports(makeExport("A", {}, { rm: [rmResult("RM-001", 3, 5)] }), makeExport("B"));
        expect(gaps.some((gap) => gap.group === "rm_recommendation" && gap.kind === "missing_in_b")).toBe(true);
        expect(gaps.some((gap) => gap.group === "bom_need" && gap.kind === "missing_in_b")).toBe(true);
    });

    test("results compare after rounding to two decimals", () => {
        const a = makeExport("A", {}, { rm: [rmResult("RM-001", 3.001, 5, 3)] });
        expect(compareExports(a, makeExport("B", {}, { rm: [rmResult("RM-001", 3.004, 5, 3)] }))).toEqual([]);
        expect(compareExports(a, makeExport("B", {}, { rm: [rmResult("RM-001", 3.02, 5, 3)] }))).toHaveLength(1);
    });
});

describe("SKU mapping (ID5)", () => {
    test("a renamed SKU on side A joins its new SKU on side B", () => {
        const a = makeExport("A", { stock: [{ ...ROWS.stock, sku: "OLD-1", ...FG_SRC }] }, { fg: [fgResult("OLD-1", 100)] });
        const b = makeExport("B", { stock: [{ ...ROWS.stock, sku: "NEW-1" }] }, { fg: [fgResult("NEW-1", 100)] });
        expect(compareExports(a, b)).not.toEqual([]);
        expect(compareExports(a, b, { skuMapping: skuMappingOf([mapRow("SKU", "FG", "OLD-1", "NEW-1")]) })).toEqual([]);
    });

    test("Q2: an FG and an RM with one code, only the RM renamed: the FG rows still join their FG SKU", () => {
        const a = makeExport("A", {
            master: [{ ...ROWS.master, sku: "X-1", ...FG_SRC }, { ...ROWS.master, sku: "X-1", type: "RM", name: "Bahan", ...RM_SRC("rm-1") }],
            stock: [{ ...ROWS.stock, sku: "X-1", qty: "5.00", ...FG_SRC }, { ...ROWS.stock, sku: "X-1", qty: "9.00", ...RM_SRC("rm-1") }],
        }, { fg: [fgResult("X-1", 100)], rm: [rmResult("X-1", 3, 1)] });
        const b = makeExport("B", {
            master: [{ ...ROWS.master, sku: "X-1" }, { ...ROWS.master, sku: "X-1-RM", type: "RM", name: "Bahan" }],
            stock: [{ ...ROWS.stock, sku: "X-1", qty: "5.00" }, { ...ROWS.stock, sku: "X-1-RM", qty: "9.00" }],
        }, { fg: [fgResult("X-1", 100)], rm: [rmResult("X-1-RM", 3, 1)] });

        expect(compareExports(a, b, { skuMapping: skuMappingOf([mapRow("SKU", "RM", "X-1", "X-1-RM")]) })).toEqual([]);
        // The old code-only rename would also rename the FG rows. A mapping row of the other type must not join.
        expect(compareExports(a, b, { skuMapping: skuMappingOf([mapRow("SKU", "FG", "X-1", "X-1-RM")]) }).length).toBeGreaterThan(0);
    });

    test("Q2: a recipe line renames its component by the type of the component, not by the type of the recipe", () => {
        const line = (extra: DataRow): DataRow => ({ ...ROWS.recipe_lines, ...extra });
        const a = makeExport("A", { recipe_lines: [
            line({ sku: "X-1", component_sku: "X-1", ...FG_SRC, component_src_type: "RM", component_src_id: "rm-1" }),
            line({ sku: "G-1", component_sku: "X-1", ...FG_SRC, component_src_type: "FG", component_src_id: null }),
        ] });
        const b = makeExport("B", { recipe_lines: [line({ sku: "X-1", component_sku: "X-1-RM" }), line({ sku: "G-1", component_sku: "X-1" })] });

        expect(compareExports(a, b, { skuMapping: skuMappingOf([mapRow("SKU", "RM", "X-1", "X-1-RM")]) })).toEqual([]);
    });

    test("Q2: a mapping row id:<uuid> joins the RM without a barcode (side A SKU is empty)", () => {
        const a = makeExport("A", { stock: [{ ...ROWS.stock, sku: "", qty: "4.00", ...RM_SRC("11111111-1111-4111-8111-111111111111") }] });
        const b = makeExport("B", { stock: [{ ...ROWS.stock, sku: "NEW-RM", qty: "4.00" }] });

        const mapping = skuMappingOf([mapRow("SKU", "RM", "id:11111111-1111-4111-8111-111111111111", "NEW-RM")]);

        expect(compareExports(a, b)).toHaveLength(2);
        expect(compareExports(a, b, { skuMapping: mapping })).toEqual([]);
        // The id of another RM does not join.
        const other = skuMappingOf([mapRow("SKU", "RM", "id:22222222-2222-4222-8222-222222222222", "NEW-RM")]);
        expect(compareExports(a, b, { skuMapping: other })).toHaveLength(2);
    });

    test("q2-F1: an RM result row without a barcode joins its `id:<uuid>` mapping row by the src_id of the row", () => {
        const id = "11111111-1111-4111-8111-111111111111";
        const a = makeExport("A", {}, { rm: [{ ...rmResult("", 3, 5), src_type: "RM", src_id: id }] });
        const b = makeExport("B", {}, { rm: [rmResult("NEW-RM", 3, 5)] });
        const mapping = skuMappingOf([mapRow("SKU", "RM", `id:${id}`, "NEW-RM")]);

        expect(compareExports(a, b, { skuMapping: mapping }).filter((gap) => gap.group === "bom_need" || gap.group === "rm_recommendation")).toEqual([]);
        // The row of another RM, and a row without a source id, do not join.
        const other = skuMappingOf([mapRow("SKU", "RM", "id:22222222-2222-4222-8222-222222222222", "NEW-RM")]);
        expect(compareExports(a, b, { skuMapping: other }).length).toBeGreaterThan(0);
        const noSource = makeExport("A", {}, { rm: [rmResult("", 3, 5)] });
        expect(compareExports(noSource, b, { skuMapping: mapping }).length).toBeGreaterThan(0);
    });

    test("Q2: the src_* columns are never compared (side B has none)", () => {
        const a = makeExport("A", { stock: [{ ...ROWS.stock, ...FG_SRC }] });
        expect(compareExports(a, makeExport("B", { stock: [ROWS.stock] }))).toEqual([]);
    });
});

describe("Q3: values set by the mapping file (ID7)", () => {
    const mapping = buildMapping([
        mapRow("STATUS", "FG", "OLD-FG", "ACTIVE"),
        mapRow("SKU", "FG", "OLD-FG", "NEW-FG"),
        mapRow("LEAD_TIME", "RM", "RM-001", "SUP-1:5"),
        mapRow("LEAD_TIME", "RM", "RM-002", "SUP-1:-"),
        mapRow("PREFERRED_SUPPLIER", "RM", "RM-001", "SUP-2"),
        mapRow("DROP_SUPPLIER", "RM", "RM-001", "SUP-3"),
    ]);
    const context = { mappingValues: mapping.values };
    const supplierGap = (sku: string, supplier: string, field: string, a: string | null, b: string | null, kind: Gap["kind"] = "changed"): Gap =>
        gap({ group: "suppliers", sku, key: `supplier_code=${supplier}`, field, kind, a, b });
    let intended: Awaited<ReturnType<typeof loadIntendedFiles>>;
    beforeAll(async () => { intended = await loadIntendedFiles([]); });

    test("STATUS: PENDING to the mapped status is removed, with the renamed SKU", () => {
        expect(applyIntended([gap({ sku: "NEW-FG", a: "PENDING", b: "ACTIVE" })], intended, context).gaps).toEqual([]);
    });

    test("STATUS: another status value, a status other than PENDING, and a SKU without a row stay GAPs", () => {
        const wrongValue = gap({ sku: "NEW-FG", a: "PENDING", b: "DISCONTINUE" });
        const notPending = gap({ sku: "NEW-FG", a: "DISCONTINUE", b: "ACTIVE" });
        const noRow = gap({ sku: "OTHER-FG", a: "PENDING", b: "ACTIVE" });
        expect(applyIntended([wrongValue, notPending, noRow], intended, context).gaps).toEqual([wrongValue, notPending, noRow]);
    });

    test("LEAD_TIME: side B equal to the mapped days, or empty for `-`, is removed whatever side A holds", () => {
        const days = supplierGap("RM-001", "SUP-1", "lead_time", "0", "5");
        const empty = supplierGap("RM-002", "SUP-1", "lead_time", "0", null);
        expect(applyIntended([days, empty], intended, context).gaps).toEqual([]);
    });

    test("LEAD_TIME: another value, another supplier, and an item without a row stay GAPs", () => {
        const wrongDays = supplierGap("RM-001", "SUP-1", "lead_time", "0", "6");
        const otherSupplier = supplierGap("RM-001", "SUP-9", "lead_time", "0", "5");
        const noRow = supplierGap("RM-777", "SUP-1", "lead_time", "0", null);
        const emptyButDays = supplierGap("RM-001", "SUP-1", "lead_time", "0", null);
        expect(applyIntended([wrongDays, otherSupplier, noRow, emptyButDays], intended, context).gaps).toEqual([wrongDays, otherSupplier, noRow, emptyButDays]);
    });

    test("PREFERRED_SUPPLIER: is_preferred false to true of the named supplier is removed; another supplier or item stays a GAP", () => {
        const intendedGap = supplierGap("RM-001", "SUP-2", "is_preferred", "false", "true");
        const otherSupplier = supplierGap("RM-001", "SUP-1", "is_preferred", "false", "true");
        const otherItem = supplierGap("RM-002", "SUP-2", "is_preferred", "false", "true");
        const reverse = supplierGap("RM-001", "SUP-2", "is_preferred", "true", "false");
        expect(applyIntended([intendedGap, otherSupplier, otherItem, reverse], intended, context).gaps).toEqual([otherSupplier, otherItem, reverse]);
    });

    test("DROP_SUPPLIER: the dropped supplier row missing on side B is removed; another row stays a GAP", () => {
        const dropped = supplierGap("RM-001", "SUP-3", "(row)", "unit_price=1", null, "missing_in_b");
        const other = supplierGap("RM-001", "SUP-1", "(row)", "unit_price=1", null, "missing_in_b");
        const otherItem = supplierGap("RM-002", "SUP-3", "(row)", "unit_price=1", null, "missing_in_b");
        const missingInA = supplierGap("RM-001", "SUP-3", "(row)", null, "unit_price=1", "missing_in_a");
        expect(applyIntended([dropped, other, otherItem, missingInA], intended, context).gaps).toEqual([other, otherItem, missingInA]);
    });

    describe("q2-F2: a mapping row of a paired RM applies to its FG item", () => {
        const RM_ID = "33333333-3333-4333-8333-333333333333";
        const paired = [{ rm_id: RM_ID, barcode: "PAIRED-BC", fg_sku: "OLD-FG" }];
        const pairedMapping = (rows: MappingRow[]) => buildMapping([mapRow("SKU", "FG", "OLD-FG", "NEW-FG"), ...rows], paired);

        test("LEAD_TIME given for the paired RM (by barcode or by id) removes the lead-time difference on the FG item row; the same field on another item stays a GAP", () => {
            for (const source of ["PAIRED-BC", `id:${RM_ID}`]) {
                const built = pairedMapping([mapRow("LEAD_TIME", "RM", source, "SUP-1:5")]);
                const onFg = supplierGap("NEW-FG", "SUP-1", "lead_time", "0", "5");
                const otherItem = supplierGap("NEW-OTHER", "SUP-1", "lead_time", "0", "5");
                expect(applyIntended([onFg, otherItem], intended, { mappingValues: built.values }).gaps).toEqual([otherItem]);
            }
        });

        test("PREFERRED_SUPPLIER and DROP_SUPPLIER of the paired RM resolve to the FG item too", () => {
            const built = pairedMapping([mapRow("PREFERRED_SUPPLIER", "RM", "PAIRED-BC", "SUP-2"), mapRow("DROP_SUPPLIER", "RM", `id:${RM_ID}`, "SUP-3")]);
            const preferred = supplierGap("NEW-FG", "SUP-2", "is_preferred", "false", "true");
            const dropped = supplierGap("NEW-FG", "SUP-3", "(row)", "unit_price=1", null, "missing_in_b");
            const otherItem = supplierGap("NEW-OTHER", "SUP-2", "is_preferred", "false", "true");
            expect(applyIntended([preferred, dropped, otherItem], intended, { mappingValues: built.values }).gaps).toEqual([otherItem]);
        });

        test("an unpaired RM keeps its own SKU, and the paired RM no longer keys on its barcode", () => {
            const built = pairedMapping([mapRow("LEAD_TIME", "RM", "PAIRED-BC", "SUP-1:5")]);
            const underBarcode = supplierGap("PAIRED-BC", "SUP-1", "lead_time", "0", "5");
            expect(applyIntended([underBarcode], intended, { mappingValues: built.values }).gaps).toEqual([underBarcode]);
        });

        test("the compare command reads paired_rms of the side A export", async () => {
            const dir = await mkdtemp(join(tmpdir(), "item-gate-q2f2-"));
            const supplier = (extra: DataRow): DataRow => ({ ...ROWS.suppliers, ...extra });
            const a = { ...makeExport("A", { suppliers: [supplier({ sku: "OLD-FG", lead_time: 0, ...FG_SRC })] }), paired_rms: paired };
            const b = makeExport("B", { suppliers: [supplier({ sku: "OLD-FG", lead_time: 5 })] });
            await writeFile(join(dir, "a.json"), JSON.stringify(a));
            await writeFile(join(dir, "b.json"), JSON.stringify(b));
            await writeFile(join(dir, "map.csv"), "KIND,SOURCE_TYPE,SOURCE_CODE,VALUE\nLEAD_TIME,RM,PAIRED-BC,SUP-1:5\n");

            const code = await main(["compare", join(dir, "a.json"), join(dir, "b.json"), "--mapping", join(dir, "map.csv"), "--out", join(dir, "report.md")]);

            expect(code).toBe(0);
        });
    });

    test("without mapping values in the context nothing is removed, and each kind counts under its own ID7 row", () => {
        const days = supplierGap("RM-001", "SUP-1", "lead_time", "0", "5");
        expect(applyIntended([days], intended).gaps).toEqual([days]);
        const applied = applyIntended([days], intended, context).applied.filter((row) => row.id.startsWith("ID7"));
        expect(applied.map((row) => [row.id, row.count])).toEqual([["ID7-STATUS", 0], ["ID7-LEAD_TIME", 1], ["ID7-PREFERRED_SUPPLIER", 0], ["ID7-DROP_SUPPLIER", 0]]);
    });

    test("the compare command applies the mapping file values (dev case: lead time 0 on side A, empty on side B)", async () => {
        const dir = await mkdtemp(join(tmpdir(), "item-gate-id7-"));
        const supplier = (extra: DataRow): DataRow => ({ ...ROWS.suppliers, ...extra });
        const a = makeExport("A", { suppliers: [supplier({ sku: "RM-001", lead_time: 0, ...RM_SRC("rm-1") }), supplier({ sku: "RM-002", lead_time: 0, ...RM_SRC("rm-2") })] });
        const b = makeExport("B", { suppliers: [supplier({ sku: "RM-001", lead_time: null }), supplier({ sku: "RM-002", lead_time: null })] });
        await writeFile(join(dir, "a.json"), JSON.stringify(a));
        await writeFile(join(dir, "b.json"), JSON.stringify(b));
        await writeFile(join(dir, "map.csv"), "KIND,SOURCE_TYPE,SOURCE_CODE,VALUE\nLEAD_TIME,RM,RM-001,SUP-1:-\n");

        const code = await main(["compare", join(dir, "a.json"), join(dir, "b.json"), "--mapping", join(dir, "map.csv"), "--out", join(dir, "report.md")]);

        const rows = (await readFile(join(dir, "report.md"), "utf8")).split("\n").filter((line) => line.startsWith("| GAP-"));
        expect(code).toBe(1);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toContain("RM-002");
    });
});

describe("console run state line of an export", () => {
    test("prints the FG run and the RM run state of the side in one line", () => {
        expect(formatRunStateLine({ fg: [], rm: [], fg_run: "completed", rm_run: "skipped_fg_forecast_mode" })).toBe("FG run: completed, RM run: skipped_fg_forecast_mode");
        expect(formatRunStateLine({ fg: [], rm: [], fg_run: "completed", rm_run: "completed" })).toBe("FG run: completed, RM run: completed");
        expect(formatRunStateLine({ fg: [], rm: [] })).toBe("FG run: not recorded, RM run: not recorded");
    });
});

describe("Q1(c): the report header prints the run state of each side", () => {
    test("renderGapReport prints the FG run and the RM run state of side A and side B", () => {
        const report = renderGapReport({
            gaps: [], applied: [],
            runStates: { a: { fg_run: "completed", rm_run: "skipped_fg_forecast_mode" }, b: { fg_run: "completed", rm_run: "completed" } },
        });
        expect(report).toContain("Run state side A: FG run completed, RM run skipped_fg_forecast_mode");
        expect(report).toContain("Run state side B: FG run completed, RM run completed");
        // The header comes before the first GAP table.
        expect(report.indexOf("Run state side A")).toBeLessThan(report.indexOf("Result:"));
    });

    test("an export without a recorded run state prints not recorded", () => {
        const report = renderGapReport({ gaps: [], applied: [], runStates: { a: {}, b: {} } });
        expect(report).toContain("Run state side A: FG run not recorded, RM run not recorded");
    });

    test("the compare command reads the run state from the two export files", async () => {
        const dir = await mkdtemp(join(tmpdir(), "item-gate-runstate-"));
        const a = makeExport("A", {}, { fg_run: "completed", rm_run: "skipped_fg_forecast_mode" });
        const b = makeExport("B", {}, { fg_run: "completed", rm_run: "completed" });
        await writeFile(join(dir, "a.json"), JSON.stringify(a));
        await writeFile(join(dir, "b.json"), JSON.stringify(b));

        await main(["compare", join(dir, "a.json"), join(dir, "b.json"), "--out", join(dir, "report.md")]);

        const report = await readFile(join(dir, "report.md"), "utf8");
        expect(report).toContain("RM run skipped_fg_forecast_mode");
        expect(report).toContain("Run state side B: FG run completed, RM run completed");
    });
});

const gap = (overrides: Partial<Gap> = {}): Gap => ({
    group: "master", sku: "GOR-30", period: null, key: "", field: "status", kind: "changed", a: "FAVOURITE", b: "ACTIVE", ...overrides,
});

describe("intended differences", () => {
    test("an intended row removes the GAP it matches and counts its use", () => {
        const intended = parseIntended(JSON.stringify({ differences: [{ id: "ID4", area: "FG status", rule: { group: "master", field: "status", a: "FAVOURITE", b: "ACTIVE" } }] }), "x.json");
        const result = applyIntended([gap(), gap({ sku: "GOR-50", b: "DISCONTINUE" })], intended);
        expect(result.gaps).toHaveLength(1);
        expect(result.gaps[0]!.sku).toBe("GOR-50");
        expect(result.applied).toEqual([{ id: "ID4", area: "FG status", count: 1 }]);
    });

    test("a rule limited to SKUs does not match another SKU", () => {
        const intended = parseIntended(JSON.stringify({ differences: [{ id: "ID1", area: "paired", rule: { group: "rm_recommendation", skus: ["GOR-30"] } }] }), "x.json");
        const result = applyIntended([gap({ group: "rm_recommendation", sku: "GOR-50" })], intended);
        expect(result.gaps).toHaveLength(1);
    });

    test("self_line matches only a recipe line whose component is its own SKU", () => {
        const intended = parseIntended(JSON.stringify({ differences: [{ id: "ID6", area: "paired recipe", rule: { group: "recipe_lines", kind: "missing_in_b", self_line: true } }] }), "x.json");
        const self = gap({ group: "recipe_lines", kind: "missing_in_b", key: "component_sku=GOR-30", field: "(row)", a: "component_sku=GOR-30", b: null });
        const other = gap({ group: "recipe_lines", kind: "missing_in_b", key: "component_sku=RM-001", field: "(row)", a: "component_sku=RM-001", b: null });
        expect(applyIntended([self, other], intended).gaps).toEqual([other]);
    });

    test("a rule without a group is refused, as is a bad file", () => {
        expect(() => parseIntended(JSON.stringify({ differences: [{ id: "X", area: "x", rule: {} }] }), "x.json")).toThrow(ArgsError);
        expect(() => parseIntended("not json", "x.json")).toThrow(ArgsError);
        expect(() => parseIntended(JSON.stringify({ differences: [{ id: "X", area: "x", rule: { group: "master" } }, { id: "X", area: "y", rule: { group: "stock" } }] }), "x.json")).toThrow(ArgsError);
    });

    test("the default S12 file removes the FAVOURITE to ACTIVE status change and the dropped self line", async () => {
        const intended = await loadIntendedFiles([]);
        const self = gap({ group: "recipe_lines", kind: "missing_in_b", sku: "GOR-30", key: "component_sku=GOR-30", field: "(row)", a: "component_sku=GOR-30", b: null });
        expect(applyIntended([gap(), self], intended, { pairedFgSkus: new Set(["GOR-30"]) }).gaps).toEqual([]);
        expect(applyIntended([gap({ b: "DISCONTINUE" })], intended).gaps).toHaveLength(1);
    });

    const pairedContext = { pairedFgSkus: new Set(["GOR-30"]) };

    // ID1 uses the SKUs of live paired FGs with count_fg_stock_in_rm_planning on, not every paired FG (g2-F1).
    const countContext = { pairedFgSkus: new Set(["GOR-30", "GOR-50"]), countFgStockSkus: new Set(["GOR-30"]) };

    test("ID1: the recommendation_quantity difference of a flagged paired FG is removed", async () => {
        const intended = await loadIntendedFiles([]);
        const flagged = gap({ group: "rm_recommendation", sku: "GOR-30", field: "recommendation_quantity", a: "5", b: "0" });

        expect(applyIntended([flagged], intended, countContext).gaps).toEqual([]);
        // Without the list in the export, nothing is removed.
        expect(applyIntended([flagged], intended).gaps).toEqual([flagged]);
        expect(applyIntended([flagged], intended, { pairedFgSkus: new Set(["GOR-30"]) }).gaps).toEqual([flagged]);
    });

    test("ID1: the same difference on a paired FG without the flag stays a GAP", async () => {
        const intended = await loadIntendedFiles([]);
        const unflagged = gap({ group: "rm_recommendation", sku: "GOR-50", field: "recommendation_quantity", a: "5", b: "0" });

        expect(applyIntended([unflagged], intended, countContext).gaps).toEqual([unflagged]);
    });

    test("ID1: another field, another kind, or another result kind of a flagged FG stays a GAP", async () => {
        const intended = await loadIntendedFiles([]);
        const totalNeed = gap({ group: "bom_need", sku: "GOR-30", key: "total", field: "total_need", a: "3", b: "4" });
        const missingRow = gap({ group: "rm_recommendation", sku: "GOR-30", kind: "missing_in_b", field: "(row)", a: "recommendation_quantity=5", b: null });
        const otherField = gap({ group: "rm_recommendation", sku: "GOR-30", field: "other_field", a: "5", b: "0" });
        const forecast = gap({ group: "fg_forecast", sku: "GOR-30", period: "2027-01", field: "final_forecast", a: "100", b: "95" });

        // Both lists set: the rm_recommendation rows would go with the old paired_fg rule.
        expect(applyIntended([missingRow, otherField, forecast], intended, countContext).gaps).toEqual([missingRow, otherField, forecast]);
        // Only the count list is set: ID6-BOM (paired_fg) stays out, so this proves that ID1 alone does not hide total_need.
        expect(applyIntended([totalNeed], intended, { countFgStockSkus: new Set(["GOR-30"]) }).gaps).toEqual([totalNeed]);
    });

    // GOR-30 has a self line worth 3 in 2027-01 and 2 in 2027-02 (total 5); GOR-50 is paired but has no self line.
    const selfContext = {
        pairedFgSkus: new Set(["GOR-30", "GOR-50"]),
        selfLineContribution: new Map([["GOR-30", new Map([["2027-01", 3], ["2027-02", 2], ["total", 5]])]]),
    };
    const bomGap = (sku: string, a: string, b: string, period: string | null = "2027-01"): Gap =>
        gap({ group: "bom_need", sku, period, key: period === null ? "total" : "", field: period === null ? "total_need" : "effective_need", a, b });

    test("ID6-BOM (a): a paired SKU whose BOM need differs by exactly its self-line contribution is removed", async () => {
        const intended = await loadIntendedFiles([]);

        expect(applyIntended([bomGap("GOR-30", "10", "7"), bomGap("GOR-30", "12", "10", "2027-02"), bomGap("GOR-30", "30", "25", null)], intended, selfContext).gaps).toEqual([]);
    });

    test("ID6-BOM (b): an extra difference from another recipe stays a GAP", async () => {
        const intended = await loadIntendedFiles([]);
        const extra = bomGap("GOR-30", "11", "7");
        const wrongSign = bomGap("GOR-30", "7", "10");

        expect(applyIntended([extra, wrongSign, bomGap("GOR-30", "31", "25", null)], intended, selfContext).gaps).toEqual([extra, wrongSign, bomGap("GOR-30", "31", "25", null)]);
    });

    test("ID6-BOM (boundary): the contribution rounds as the compare step rounds (toFixed), not with Math.round", async () => {
        const intended = await loadIntendedFiles([]);
        // 1.005 prints as 1 (toFixed), so a 1.01 difference is an extra GAP; 2.675 prints as 2.67, so a 2.67 difference is intended.
        const context = {
            pairedFgSkus: new Set(["GOR-30"]),
            selfLineContribution: new Map([["GOR-30", new Map([["2027-01", 1.005], ["2027-02", 2.675]])]]),
        };
        const extraGap = bomGap("GOR-30", "1.01", "0");
        const intendedGap = bomGap("GOR-30", "2.67", "0", "2027-02");

        expect(applyIntended([extraGap, intendedGap], intended, context).gaps).toEqual([extraGap]);
    });

    test("ID6-BOM (c): a paired SKU without a self line stays a GAP for any BOM need difference, and so does a missing month", async () => {
        const intended = await loadIntendedFiles([]);
        const noSelfLine = bomGap("GOR-50", "3", "0");
        const otherMonth = bomGap("GOR-30", "3", "0", "2027-03");
        const missingRow = gap({ group: "bom_need", sku: "GOR-30", period: "2027-01", kind: "missing_in_b", field: "(row)", a: "effective_need=3", b: null });

        expect(applyIntended([noSelfLine, otherMonth, missingRow], intended, selfContext).gaps).toEqual([noSelfLine, otherMonth, missingRow]);
        // Without the contribution map in the context, nothing is removed.
        expect(applyIntended([bomGap("GOR-30", "10", "7")], intended, { pairedFgSkus: new Set(["GOR-30"]) }).gaps).toHaveLength(1);
    });

    test("selfLineContributions: quantity of the self lines times the side A FG Forecast, per SKU and month, mapped to side B SKUs", () => {
        const selfLine = (sku: string, quantity: string): DataRow => ({ sku, component_sku: sku, quantity, use_size_calc: false });
        const a = makeExport("A", { recipe_lines: [selfLine("OLD-30", "0.500000"), { ...ROWS.recipe_lines, sku: "OLD-30" }, selfLine("GOR-70", "1.000000")] }, {
            fg: [{ sku: "OLD-30", monthly: [...fgResult("OLD-30", 10, 1).monthly, ...fgResult("OLD-30", 10, 2).monthly] }, fgResult("GOR-70", 4, 1), fgResult("GOR-90", 8, 1)],
        });

        const map = selfLineContributions(a, skuMappingOf([mapRow("SKU", "FG", "OLD-30", "NEW-30")]));

        expect(map.get("NEW-30")).toEqual(new Map([["2027-01", 5], ["2027-02", 5], ["total", 10]]));
        expect(map.get("GOR-70")).toEqual(new Map([["2027-01", 4], ["total", 4]]));
        expect(map.has("GOR-90")).toBe(false);
        expect(map.has("OLD-30")).toBe(false);
    });

    test("ID6: the dropped self line and the BOM need of a paired FG are removed, the same on an unpaired FG stay GAPs", async () => {
        const intended = await loadIntendedFiles([]);
        const selfLine = (sku: string): Gap => gap({ group: "recipe_lines", kind: "missing_in_b", sku, key: `component_sku=${sku}`, field: "(row)", a: `component_sku=${sku}`, b: null });
        const bom = (sku: string): Gap => gap({ group: "bom_need", sku, period: "2027-01", field: "effective_need", a: "3", b: "0" });

        expect(applyIntended([selfLine("GOR-30"), bom("GOR-30")], intended, selfContext).gaps).toEqual([]);
        expect(applyIntended([selfLine("GOR-50"), bom("GOR-50")], intended, pairedContext).gaps).toEqual([selfLine("GOR-50"), bom("GOR-50")]);
        // A paired FG keeps its real recipe lines: a missing non-self line is still a GAP.
        const other = gap({ group: "recipe_lines", kind: "missing_in_b", sku: "GOR-30", key: "component_sku=RM-001", field: "(row)", a: "component_sku=RM-001", b: null });
        expect(applyIntended([other], intended, pairedContext).gaps).toEqual([other]);
    });

    test("the compare command removes the BOM need difference of a self line and keeps the one of a paired FG without a self line", async () => {
        const dir = await mkdtemp(join(tmpdir(), "item-gate-bom-"));
        const selfLine: DataRow = { sku: "GOR-30", component_sku: "GOR-30", quantity: "1.000000", use_size_calc: false };
        const a = {
            ...makeExport("A", { recipe_lines: [selfLine] }, { fg: [fgResult("GOR-30", 3)], rm: [rmResult("GOR-30", 3, 0), rmResult("GOR-50", 3, 0)] }),
            paired_fg_skus: ["GOR-30", "GOR-50"],
        };
        const b = makeExport("B", {}, { rm: [rmResult("GOR-30", 0, 0), rmResult("GOR-50", 0, 0)] });
        await writeFile(join(dir, "a.json"), JSON.stringify(a));
        await writeFile(join(dir, "b.json"), JSON.stringify(b));

        const code = await main(["compare", join(dir, "a.json"), join(dir, "b.json"), "--out", join(dir, "report.md")]);

        const rows = (await readFile(join(dir, "report.md"), "utf8")).split("\n").filter((line) => line.startsWith("| GAP-"));
        expect(code).toBe(1);
        expect(rows.filter((line) => line.includes("GOR-30"))).toHaveLength(1);
        expect(rows.filter((line) => line.includes("GOR-30"))[0]).toContain("fg_forecast");
        expect(rows.filter((line) => line.includes("GOR-50") && line.includes("bom_need"))).toHaveLength(2);
    });

    test("the compare command reads count_fg_stock_skus of side A and removes only the flagged FG recommendation difference", async () => {
        const dir = await mkdtemp(join(tmpdir(), "item-gate-paired-"));
        const a = { ...makeExport("A", {}, { rm: [rmResult("GOR-30", 3, 5), rmResult("GOR-50", 3, 5)] }), paired_fg_skus: ["GOR-30", "GOR-50"], count_fg_stock_skus: ["GOR-30"] };
        const b = makeExport("B", {}, { rm: [rmResult("GOR-30", 3, 0), rmResult("GOR-50", 3, 0)] });
        await writeFile(join(dir, "a.json"), JSON.stringify(a));
        await writeFile(join(dir, "b.json"), JSON.stringify(b));

        const code = await main(["compare", join(dir, "a.json"), join(dir, "b.json"), "--out", join(dir, "report.md")]);

        const report = await readFile(join(dir, "report.md"), "utf8");
        expect(code).toBe(1);
        expect(report.split("\n").filter((line) => line.startsWith("| GAP-"))).toHaveLength(1);
        expect(report).toContain("GOR-50");
        expect(report.split("\n").filter((line) => line.startsWith("| GAP-") && line.includes("GOR-30"))).toHaveLength(0);
    });
});

describe("GAP report", () => {
    test("is Markdown with one table row per GAP and escapes pipes", () => {
        const report = renderGapReport({ gaps: [gap(), gap({ sku: "A|B", group: "fg_forecast", period: "2027-01", field: "final_forecast", a: "100", b: "95" })], applied: [{ id: "ID4", area: "FG status", count: 2 }] });
        const rows = report.split("\n").filter((line) => line.startsWith("| GAP-"));
        expect(rows).toHaveLength(2);
        expect(report).toContain("A\\|B");
        expect(report).toContain("2027-01");
        expect(report).toContain("ID4");
        expect(report).toContain("2 GAP");
    });

    test("a run without GAP says so", () => {
        const report = renderGapReport({ gaps: [], applied: [] });
        expect(report).toContain("0 GAP");
        expect(report.split("\n").filter((line) => line.startsWith("| GAP-"))).toHaveLength(0);
    });
});

describe("compare command", () => {
    test("parses the flags and rejects a missing file", () => {
        expect(parseCompareArgs(["compare", "a.json", "b.json", "--intended", "i.json", "--out", "r.md"])).toEqual({
            aPath: "a.json", bPath: "b.json", intendedPaths: ["i.json"], outPath: "r.md", mappingPath: null,
        });
        expect(() => parseCompareArgs(["compare", "a.json", "b.json"])).toThrow(ArgsError);
        expect(() => parseCompareArgs(["compare", "a.json", "--out", "r.md"])).toThrow(ArgsError);
    });

    async function run(a: GateExport, b: GateExport): Promise<{ code: number; report: string }> {
        const dir = await mkdtemp(join(tmpdir(), "item-gate-compare-"));
        await writeFile(join(dir, "a.json"), JSON.stringify(a));
        await writeFile(join(dir, "b.json"), JSON.stringify(b));
        const code = await main(["compare", join(dir, "a.json"), join(dir, "b.json"), "--out", join(dir, "report.md")]);
        return { code, report: await readFile(join(dir, "report.md"), "utf8") };
    }

    test("AC31: exits 1 and writes one GAP row when side B holds 95 against 100", async () => {
        const { code, report } = await run(makeExport("A", {}, { fg: [fgResult("GOR-30", 100)] }), makeExport("B", {}, { fg: [fgResult("GOR-30", 95)] }));
        expect(code).toBe(1);
        expect(report).toContain("GOR-30");
    });

    test("AC30: exits 0 when both sides agree", async () => {
        const { code } = await run(makeExport("A", { stock: [ROWS.stock] }), makeExport("B", { stock: [ROWS.stock] }));
        expect(code).toBe(0);
    });
});
