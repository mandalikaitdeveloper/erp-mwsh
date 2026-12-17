import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm as removeDir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../../../config/prisma.js";
import { databaseNameOf } from "../../../../scripts/item-migration/args.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { findMismatches } from "../../../../scripts/item-migration/control-totals.js";
import { main } from "../../../../scripts/item-migration/index.js";
import { createFgRecipe, createSupplier, createSupplierMaterialFull } from "./legacy-fixture.js";
import { csvOf, itemBySku, NOTHING_WRITTEN, resetApplyWorld, seedFg, seedPair, seedRm, stageOneTwoCounts } from "./apply-fixture.js";

beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const output = (result: { lines: string[] }): string => result.lines.join("\n");

describe("runApply stage 2: item suppliers (BR7)", () => {
    test("AC12: a supplier row keeps supplier, price, currency, MOQ, lead time, and the preferred flag", async () => {
        const rm = await seedRm("BTL-30");
        const supplier = await createSupplier("SUP-1");
        await createSupplierMaterialFull(rm.id, supplier, { unit_price: 1500, currency: "IDR", min_buy: 1000, lead_time: 14, is_preferred: true });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const item = await itemBySku("BTL-30");
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: item!.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ supplier_id: supplier, currency: "IDR", lead_time: 14, is_preferred: true });
        expect(rows[0]!.unit_price.toString()).toBe("1500");
        expect(Number(rows[0]!.min_buy)).toBe(1000);
    });

    test("a supplier row of a paired RM goes to the FG item (BR2)", async () => {
        const { rm } = await seedPair("A30-GOR");
        const supplier = await createSupplier("SUP-1");
        await createSupplierMaterialFull(rm.id, supplier, { unit_price: 20, currency: "USD", is_preferred: true });

        await runApply(prisma, { mapping: null });

        const item = await itemBySku("A30-GOR");
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: item!.id } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ supplier_id: supplier, currency: "USD", min_buy: null, lead_time: null });
    });

    test("a PREFERRED_SUPPLIER mapping row makes the chosen row preferred", async () => {
        const rm = await seedRm("ALK-96");
        const first = await createSupplier("SUP-1");
        const second = await createSupplier("SUP-2");
        await createSupplierMaterialFull(rm.id, first, { unit_price: 10, is_preferred: false });
        await createSupplierMaterialFull(rm.id, second, { unit_price: 11, is_preferred: false });

        const result = await runApply(prisma, { mapping: csvOf("PREFERRED_SUPPLIER,RM,ALK-96,SUP-2") });

        expect(result.exitCode).toBe(0);
        const item = await itemBySku("ALK-96");
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: item!.id }, orderBy: { supplier_id: "asc" } });
        expect(rows.map((row) => [row.supplier_id, row.is_preferred])).toEqual([[first, false], [second, true]]);
    });

    test("a DROP_SUPPLIER mapping row removes the dropped supplier from the 6 rows of an RM", async () => {
        const rm = await seedRm("ALK-97");
        const suppliers: number[] = [];
        for (let index = 1; index <= 6; index += 1) suppliers.push(await createSupplier(`SUPD-${index}`));
        for (const [index, supplier] of suppliers.entries()) {
            await createSupplierMaterialFull(rm.id, supplier, { unit_price: 10 + index, is_preferred: index === 0 });
        }

        const result = await runApply(prisma, { mapping: csvOf("DROP_SUPPLIER,RM,ALK-97,SUPD-6") });

        expect(result.exitCode).toBe(0);
        const item = await itemBySku("ALK-97");
        const rows = await prisma.itemSupplier.findMany({ where: { item_id: item!.id } });
        expect(rows).toHaveLength(5);
        expect(rows.map((row) => row.supplier_id)).not.toContain(suppliers[5]!);
    });
});

describe("runApply stage 2: production recipes (BR8)", () => {
    test("AC13: the recipe of an FG keeps its lines; a paired RM maps to the FG item; the unit stays NULL (component item unit)", async () => {
        const gor = await seedFg("GOR-30");
        const botol = await seedRm("BTL-30");
        const { rm: pairedRm } = await seedPair("A30-GOR");
        await createFgRecipe(gor.id, [{ rm_id: botol.id, quantity: 1 }, { rm_id: pairedRm.id, quantity: 1, use_size_calc: true }], "Resep GOR");

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const gorItem = await itemBySku("GOR-30");
        const botolItem = await itemBySku("BTL-30");
        const pairedItem = await itemBySku("A30-GOR");
        const recipe = await prisma.productionRecipe.findUnique({ where: { item_id: gorItem!.id }, include: { lines: { orderBy: { id: "asc" } } } });
        expect(recipe).toMatchObject({ item_type: "FG", description: "Resep GOR", created_by: "system:item-migration" });
        expect(recipe!.lines.map((line) => [line.component_item_id, Number(line.quantity), line.use_size_calc, line.unit_id])).toEqual([
            [botolItem!.id, 1, false, null],
            [pairedItem!.id, 1, true, null],
        ]);
    });

    test("AC34: a self line is dropped, and a recipe with no line left is not created", async () => {
        const { fg: gs, rm: gsRm } = await seedPair("GS15-B5");
        const { fg: kem, rm: kemRm } = await seedPair("KEM-GIF");
        await createFgRecipe(gs.id, [{ rm_id: gsRm.id, quantity: 1 }, { rm_id: kemRm.id, quantity: 1 }]);
        await createFgRecipe(kem.id, [{ rm_id: kemRm.id, quantity: 1 }]);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const gsItem = await itemBySku("GS15-B5");
        const kemItem = await itemBySku("KEM-GIF");
        const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: gsItem!.id } });
        expect(lines.map((line) => [line.component_item_id, Number(line.quantity)])).toEqual([[kemItem!.id, 1]]);
        expect(await prisma.productionRecipe.findUnique({ where: { item_id: kemItem!.id } })).toBeNull();
        expect(await prisma.productionRecipe.count()).toBe(1);
    });

    test("two lines with the same component stay two lines (fixed and size-based)", async () => {
        const fg = await seedFg("GOR-30");
        const rm = await seedRm("BTL-30");
        await createFgRecipe(fg.id, [{ rm_id: rm.id, quantity: 2 }, { rm_id: rm.id, quantity: 0.5, use_size_calc: true }]);

        await runApply(prisma, { mapping: null });

        const item = await itemBySku("GOR-30");
        const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: item!.id }, orderBy: { id: "asc" } });
        expect(lines.map((line) => [Number(line.quantity), line.use_size_calc])).toEqual([[2, false], [0.5, true]]);
    });

    test("a recipe with no line at all is not created", async () => {
        const fg = await seedFg("GOR-30");
        await createFgRecipe(fg.id, []);

        await runApply(prisma, { mapping: null });

        expect(await prisma.productionRecipe.count()).toBe(0);
    });
});

describe("runApply control totals of stages 1–2 (BR13)", () => {
    test("every total of the report is equal; counts and quantity sums cover suppliers and recipes", async () => {
        const { fg, rm } = await seedPair("A30-GOR");
        const botol = await seedRm("BTL-30");
        const supplier = await createSupplier("SUP-1");
        await createSupplierMaterialFull(botol.id, supplier, { unit_price: 1500, min_buy: 1000, lead_time: 14, is_preferred: true });
        await createFgRecipe(fg.id, [{ rm_id: rm.id, quantity: 1 }, { rm_id: botol.id, quantity: 3.5 }]);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const totals = new Map((result.report.control_totals ?? []).map((total) => [total.name, total]));
        expect(totals.get("supplier_rows")).toMatchObject({ source: "1", target: "1" });
        expect(totals.get("recipes")).toMatchObject({ source: "1", target: "1" });
        expect(totals.get("recipe_lines")).toMatchObject({ source: "1", target: "1" });
        expect(totals.get("recipe_quantity_sum")).toMatchObject({ source: "3.500000", target: "3.500000" });
        expect((result.report.control_totals ?? []).every((total) => total.source === total.target)).toBe(true);
        expect(output(result)).toContain("recipe_lines");
    });

    test("findMismatches lists each total whose source and target differ", () => {
        const mismatches = findMismatches([
            { name: "items", source: "5", target: "5" },
            { name: "recipe_lines", source: "4", target: "3" },
        ]);

        expect(mismatches).toEqual([{ name: "recipe_lines", source: "4", target: "3" }]);
    });
});

describe("item:migrate --apply (command)", () => {
    test("writes the items, prints the report, and writes the JSON report", async () => {
        await seedFg("GOR-30");
        const directory = await mkdtemp(join(tmpdir(), "item-migration-test-"));
        const reportPath = join(directory, "report.json");
        const env = { DATABASE_URL: process.env.DATABASE_URL };

        try {
            const code = await main(["--apply", "--confirm-db", databaseNameOf(env.DATABASE_URL!), "--report", reportPath], env);

            expect(code).toBe(0);
            expect(await prisma.item.count()).toBe(1);
            const report = JSON.parse(await readFile(reportPath, "utf8"));
            expect(report.mode).toBe("APPLY");
            expect(report.control_totals.length).toBeGreaterThan(0);
        } finally {
            await removeDir(directory, { recursive: true });
        }
    });

    test("a wrong --confirm-db exits 2 and writes nothing", async () => {
        await seedFg("GOR-30");

        const code = await main(["--apply", "--confirm-db", "wrong_db"], { DATABASE_URL: process.env.DATABASE_URL });

        expect(code).toBe(2);
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });
});
