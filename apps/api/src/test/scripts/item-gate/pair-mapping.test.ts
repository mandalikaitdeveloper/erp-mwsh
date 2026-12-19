import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compareExports, type Gap } from "../../../../scripts/item-gate/compare.js";
import type { DataGroup, DataRow } from "../../../../scripts/item-gate/export-data.js";
import { main, type GateExport } from "../../../../scripts/item-gate/index.js";
import { applyIntended, buildIntendedContext, loadIntendedFiles } from "../../../../scripts/item-gate/intended.js";
import { buildMapping } from "../../../../scripts/item-gate/mapping.js";
import type { MappingRow } from "../../../../scripts/item-migration/mapping-file.js";

// S12c-2 T31 (Q42): the mapping file of the migration script holds PAIR, UNIT, and OTHERS rows. The compare step reads the same file.
const RM_ID = "44444444-4444-4444-8444-444444444444";
const mapRow = (kind: MappingRow["kind"], source_type: MappingRow["source_type"], source_code: string, value: string): MappingRow => ({ line: 2, kind, source_type, source_code, value });
const emptyGroups = (): Record<DataGroup, DataRow[]> => ({ master: [], stock: [], issuance: [], recipe_lines: [], suppliers: [], open_po_lines: [], work_orders: [] });
const makeExport = (side: "A" | "B", data: Partial<Record<DataGroup, DataRow[]>> = {}, extra: Partial<GateExport> = {}): GateExport => ({
    side, data: { ...emptyGroups(), ...data }, results: { fg: [], rm: [] }, ...extra,
});
const supplierGap = (sku: string, field: string, a: string | null, b: string | null): Gap => ({
    group: "suppliers", sku, period: null, key: "supplier_code=SUP-1", field, kind: "changed", a, b,
});

describe("buildMapping: PAIR rows", () => {
    test("a PAIR row joins the RM rows of side A to the FG SKU of side B (by barcode and by id)", () => {
        for (const source of ["P-1", `id:${RM_ID}`]) {
            const { skuMapping } = buildMapping([mapRow("SKU", "FG", "P-1", "P-NEW"), mapRow("PAIR", "RM", source, "P-1")]);

            const a = makeExport("A", { stock: [{ sku: "P-1", location_id: "w1", condition: "GOOD", qty: "40.00", src_type: "RM", src_id: RM_ID }] });
            const b = makeExport("B", { stock: [{ sku: "P-NEW", location_id: "w1", condition: "GOOD", qty: "40.00" }] });
            expect(compareExports(a, b, { skuMapping })).toEqual([]);
        }
    });

    test("a mapping row of the paired RM (by id) applies to the FG item, with no pair in the side A export", () => {
        const built = buildMapping([mapRow("PAIR", "RM", `id:${RM_ID}`, "P-1"), mapRow("LEAD_TIME", "RM", `id:${RM_ID}`, "SUP-1:5")]);

        const rows = [supplierGap("P-1", "lead_time", "0", "5"), supplierGap("OTHER", "lead_time", "0", "5")];
        expect(applyIntended(rows, intended, { mappingValues: built.values }).gaps).toEqual([rows[1]!]);
    });

    test("the paired set is the union of the export pairs and the PAIR rows", () => {
        const built = buildMapping([mapRow("PAIR", "RM", "P-1", "P-1")]);
        const a = makeExport("A", {}, { paired_fg_skus: ["LEGACY-1"] });

        const context = buildIntendedContext(a, makeExport("B"), built.skuMapping, built.values);

        expect([...context.pairedFgSkus!].sort()).toEqual(["LEGACY-1", "P-1"]);
    });

    test("UNIT and OTHERS rows change no SKU, no pair, and no value", () => {
        const plain = buildMapping([]);
        const built = buildMapping([mapRow("UNIT", "RM", "P-1", "PCS"), mapRow("UNIT", "FG", "P-1", "PCS"), mapRow("OTHERS", "FG", "P-1", "false")]);

        expect([...built.skuMapping]).toEqual([...plain.skuMapping]);
        expect([...built.values.pairedFgSkus]).toEqual([]);
    });
});

describe("compare command: the mapping file with the new kinds", () => {
    test("PAIR, UNIT, and OTHERS rows are accepted; the run ends with the GAPs of the data", async () => {
        const dir = await mkdtemp(join(tmpdir(), "item-gate-pair-"));
        await writeFile(join(dir, "a.json"), JSON.stringify(makeExport("A", {}, { paired_fg_skus: [] })));
        await writeFile(join(dir, "b.json"), JSON.stringify(makeExport("B")));
        await writeFile(join(dir, "map.csv"), [
            "KIND,SOURCE_TYPE,SOURCE_CODE,VALUE", "PAIR,RM,P-1,P-1", "UNIT,RM,P-1,PCS", "OTHERS,FG,P-1,false", "LEAD_TIME,RM,P-1,SUP-1:5",
        ].join("\n"));

        const code = await main(["compare", join(dir, "a.json"), join(dir, "b.json"), "--mapping", join(dir, "map.csv"), "--out", join(dir, "report.md")]);

        expect(code).toBe(0);
    });
});

let intended: Awaited<ReturnType<typeof loadIntendedFiles>>;
beforeAll(async () => { intended = await loadIntendedFiles([]); });
