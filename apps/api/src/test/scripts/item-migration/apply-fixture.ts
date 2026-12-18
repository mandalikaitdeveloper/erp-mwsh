import prisma from "../../../config/prisma.js";
import { cleanupKeyRows } from "./key-table-fixture.js";
import { cleanupItemWorld, cleanupLegacyFixtures, createFg, createFgCategory, createFgSize, createRm, createRmCategory, type FgFixture, type RmFixture } from "./legacy-fixture.js";

// Helpers of the apply stage tests (T7–T9). A legacy FG needs a category and a size, and a legacy RM needs a
// category, before an item can be written from it (columns category_id, size_id are NOT NULL or CHECKed on `items`).

let fgCategory: number | null = null;
let rmCategory: number | null = null;

/** Removes every row of the item world, then every legacy fixture row; forgets the default categories. */
export async function resetApplyWorld(): Promise<void> {
    await cleanupKeyRows();
    await cleanupItemWorld();
    await cleanupLegacyFixtures();
    fgCategory = null;
    rmCategory = null;
}

/** An FG that can become an item: it has a category, a unit, and a size. */
export async function seedFg(code: string, extra: Partial<FgFixture> = {}) {
    const category_id = extra.category_id !== undefined ? extra.category_id : (fgCategory ??= await createFgCategory("IMIG FG Kategori"));
    const size_id = extra.size_id !== undefined ? extra.size_id : await createFgSize();
    return createFg({ ...extra, code, category_id, size_id });
}

/** An RM that can become an item: it has a category and a unit. */
export async function seedRm(barcode: string | null, extra: Partial<RmFixture> = {}) {
    const category_id = extra.category_id !== undefined ? extra.category_id : (rmCategory ??= await createRmCategory("IMIG RM Kategori"));
    return createRm({ ...extra, barcode, category_id });
}

/** An FG and the RM paired to it (equal code and barcode). */
export async function seedPair(code: string, extra: Partial<FgFixture> = {}) {
    const fg = await seedFg(code, extra);
    const rm = await seedRm(code, { paired_fg_id: fg.id, unit_id: fg.unit_id });
    return { fg, rm };
}

export const csvOf = (...lines: string[]): Buffer => Buffer.from(["KIND,SOURCE_TYPE,SOURCE_CODE,VALUE", ...lines].join("\n"), "utf8");

export async function itemBySku(sku: string) {
    return prisma.item.findUnique({ where: { sku } });
}

/** Row counts of every item-world table that stages 1–2 write (stage tests assert "nothing written" with it). */
export async function stageOneTwoCounts() {
    return {
        items: await prisma.item.count(),
        categories: await prisma.itemCategory.count(),
        suppliers: await prisma.itemSupplier.count(),
        recipes: await prisma.productionRecipe.count(),
        lines: await prisma.productionRecipeLine.count(),
    };
}

/**
 * Distinct legacy category names (`lower(btrim(name))`, BR5) now in `finish_good_categories` and `raw_mat_categories`.
 * The script copies every legacy category (data.md §1), and an earlier test file may leave legacy rows (L573), so a test
 * that counts item categories compares with this number instead of a literal. Call it after the seeding, before the run.
 */
export async function legacyCategoryNameCount(): Promise<number> {
    const rows = await prisma.$queryRaw<{ total: number }[]>`
        SELECT count(DISTINCT lower(btrim(name)))::int AS total
        FROM (SELECT name FROM finish_good_categories UNION ALL SELECT name FROM raw_mat_categories) legacy`;
    return rows[0]!.total;
}

export const NOTHING_WRITTEN = { items: 0, categories: 0, suppliers: 0, recipes: 0, lines: 0 };
