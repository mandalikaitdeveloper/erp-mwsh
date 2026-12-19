import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { createFgRecipe, createSupplier, createSupplierMaterialFull } from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedFg, seedPair, seedRm } from "./apply-fixture.js";

// S12e (release BR25, AC42): the script copies `created_at` and `updated_at` of each FG and RM to its item (a paired RM
// merge keeps the FG values), of each supplier row to `item_suppliers`, and of each recipe to `production_recipes`.
beforeEach(resetApplyWorld);
afterEach(resetApplyWorld);

const CREATED = new Date("2026-10-07T02:00:00.000Z");
const UPDATED = new Date("2026-11-20T05:30:00.000Z");
const iso = (value: Date | null | undefined) => value?.toISOString();

describe("S12e BR25: source timestamps", () => {
    test("AC42: an FG and an RM item keep the created_at and updated_at of their source rows", async () => {
        const fg = await seedFg("GOR-30");
        const rm = await seedRm("BTL-30");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { created_at: CREATED, updated_at: UPDATED } });
        await prisma.$executeRaw`UPDATE raw_materials SET created_at = ${new Date("2026-09-01T00:00:00.000Z")}, updated_at = ${new Date("2026-09-15T00:00:00.000Z")} WHERE id = ${rm.id}`;

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const fgItem = await itemBySku("GOR-30");
        const rmItem = await itemBySku("BTL-30");
        expect(iso(fgItem?.created_at)).toBe(CREATED.toISOString());
        expect(iso(fgItem?.updated_at)).toBe(UPDATED.toISOString());
        expect(iso(rmItem?.created_at)).toBe("2026-09-01T00:00:00.000Z");
        expect(iso(rmItem?.updated_at)).toBe("2026-09-15T00:00:00.000Z");
    });

    test("AC42: a paired RM merge keeps the FG timestamps on the one item", async () => {
        const { fg, rm } = await seedPair("A30-GOR");
        await prisma.finishGood.update({ where: { id: fg.id }, data: { created_at: CREATED, updated_at: UPDATED } });
        await prisma.$executeRaw`UPDATE raw_materials SET created_at = ${new Date("2025-01-01T00:00:00.000Z")}, updated_at = ${new Date("2026-12-01T00:00:00.000Z")} WHERE id = ${rm.id}`;

        await runApply(prisma, { mapping: null });

        const item = await itemBySku("A30-GOR");
        expect(iso(item?.created_at)).toBe(CREATED.toISOString());
        expect(iso(item?.updated_at)).toBe(UPDATED.toISOString());
    });

    test("AC42: a supplier row and a recipe keep their source timestamps", async () => {
        const rm = await seedRm("BTL-50");
        const fg = await seedFg("GOR-50");
        const supplier = await createSupplier("SUP-TS");
        await createSupplierMaterialFull(rm.id, supplier, { unit_price: 10, is_preferred: true });
        await createFgRecipe(fg.id, [{ rm_id: rm.id, quantity: 2 }], "resep");
        await prisma.$executeRaw`UPDATE supplier_materials SET created_at = ${CREATED}, updated_at = ${UPDATED} WHERE raw_material_id = ${rm.id}`;
        await prisma.$executeRaw`UPDATE fg_recipes SET created_at = ${new Date("2026-08-01T00:00:00.000Z")}, updated_at = ${new Date("2026-08-02T00:00:00.000Z")} WHERE fg_id = ${fg.id}`;

        await runApply(prisma, { mapping: null });

        const rmItem = await itemBySku("BTL-50");
        const fgItem = await itemBySku("GOR-50");
        const supplierRow = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: rmItem!.id } });
        const recipe = await prisma.productionRecipe.findFirstOrThrow({ where: { item_id: fgItem!.id } });
        expect(iso(supplierRow.created_at)).toBe(CREATED.toISOString());
        expect(iso(supplierRow.updated_at)).toBe(UPDATED.toISOString());
        expect(iso(recipe.created_at)).toBe("2026-08-01T00:00:00.000Z");
        expect(iso(recipe.updated_at)).toBe("2026-08-02T00:00:00.000Z");
    });

    test("AC42 (S12e QA C22): a recipe line keeps the timestamps of its source line", async () => {
        const rm = await seedRm("BTL-60");
        const fg = await seedFg("GOR-60");
        await createFgRecipe(fg.id, [{ rm_id: rm.id, quantity: 3 }]);
        await prisma.$executeRaw`UPDATE fg_recipe_items SET created_at = ${CREATED}, updated_at = ${UPDATED} WHERE fg_id = ${fg.id}`;

        await runApply(prisma, { mapping: null });

        const fgItem = await itemBySku("GOR-60");
        const line = await prisma.productionRecipeLine.findFirstOrThrow({ where: { recipe_item_id: fgItem!.id } });
        expect(iso(line.created_at)).toBe(CREATED.toISOString());
        expect(iso(line.updated_at)).toBe(UPDATED.toISOString());
    });

    test("AC42: an RM with NULL updated_at gives its item the RM created_at as updated_at", async () => {
        const rm = await seedRm("BTL-70");
        await prisma.$executeRaw`UPDATE raw_materials SET created_at = ${CREATED}, updated_at = NULL WHERE id = ${rm.id}`;

        await runApply(prisma, { mapping: null });

        const item = await itemBySku("BTL-70");
        expect(iso(item?.created_at)).toBe(CREATED.toISOString());
        expect(iso(item?.updated_at)).toBe(CREATED.toISOString());
    });
});
