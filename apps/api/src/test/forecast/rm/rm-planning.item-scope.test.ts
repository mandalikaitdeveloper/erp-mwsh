import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { loadItemBomNeeds } from "../../../modules/application/forecast/recipe/recipe-bom.item.shared.js";
import {
    fetchPlannedItems,
    resolveItemPlanningGroups,
} from "../../../modules/application/forecast/rm/internal/rm-planning.item-scope.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { cleanupLegacyRows, createLegacyRm } from "../../production/legacy-rows.fixture.js";

// Item scope of RM Recommendation (S3b-1 T9, docs/modules/forecast/rm-items BR1, BR10, BR11, BR17).
// Real Postgres; no app import. The need source is the item BOM projection (T8).
const PREFIX = "RMIS-";
const fixture = itemPlanningFixture(PREFIX);
const PERIOD = { start_month: 1, start_year: 2027, horizon: 2 };
// BR10 compares the exact slug; the category may exist already, so the test deletes it only when it created it.
const FRAGRANCE_SLUG = "fragrance-oil";
let createdFragranceCategory = false;
const SUPPLIER_PREFIX = "RMISS";
const SPECIAL_SKUS = ["FO-ALK", "KTP-GOR", "KTL-HOL", "KA-0.6MM"];
// Ids of the fixed-SKU items this file created; cleanup deletes only these rows (T04, T06). The fixture create fails on an
// existing SKU, so a fixed-SKU item that was there before the file is never touched.
const createdSpecialIds: string[] = [];
const createSpecialRm = async (sku: string): Promise<{ id: string; sku: string }> => {
    const item = await fixture.createRm({ sku });
    createdSpecialIds.push(item.id);
    return item;
};
const createSpecialFg = async (input: Parameters<typeof fixture.createFg>[0]): Promise<{ id: string; sku: string }> => {
    const item = await fixture.createFg(input);
    createdSpecialIds.push(item.id);
    return item;
};

async function cleanupExtras(): Promise<void> {
    await prisma.itemSupplier.deleteMany({ where: { supplier: { code: { startsWith: SUPPLIER_PREFIX } } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: SUPPLIER_PREFIX } } });
}

async function cleanupAll(): Promise<void> {
    await cleanupExtras();
    // Fixed SKUs (outside the prefix) go first: their recipes and rows cascade or are removed by item.
    const specialIds = createdSpecialIds.splice(0);
    await prisma.forecast.deleteMany({ where: { item_id: { in: specialIds } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { item_id: { in: specialIds } } });
    await prisma.productionRecipe.deleteMany({ where: { OR: [{ item_id: { in: specialIds } }, { lines: { some: { component_item_id: { in: specialIds } } } }] } });
    await prisma.itemStockBalance.deleteMany({ where: { item_id: { in: specialIds } } });
    await prisma.item.deleteMany({ where: { id: { in: specialIds } } });
    await fixture.cleanup();
    if (createdFragranceCategory) await prisma.itemCategory.deleteMany({ where: { slug: FRAGRANCE_SLUG } });
    createdFragranceCategory = false;
}

beforeEach(async () => {
    await cleanupAll();
    await fixture.pinSetting();
});
afterEach(async () => {
    await cleanupAll();
    await fixture.restoreSetting();
});

/** The planned items of the FG-mode need source, as the list reads them. */
async function plannedSkus(): Promise<string[]> {
    const needs = await loadItemBomNeeds(prisma, PERIOD);
    const planned = await fetchPlannedItems(prisma, { needItemIds: new Set(needs.keys()) });
    return planned.map((item) => item.sku).filter((sku) => sku.startsWith(PREFIX) || SPECIAL_SKUS.includes(sku)).sort();
}

async function addSupplier(itemId: string, suffix: string, kind: { fragrance?: boolean; source: "LOCAL" | "IMPORT" }): Promise<void> {
    const supplier = await prisma.supplier.create({
        data: {
            code: `${SUPPLIER_PREFIX}${suffix}`,
            name: `${SUPPLIER_PREFIX} ${suffix}`,
            slug: `${SUPPLIER_PREFIX}${suffix}`.toLowerCase(),
            source: kind.source,
            is_fragrance: kind.fragrance ?? false,
        },
    });
    await prisma.itemSupplier.create({
        data: { item_id: itemId, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true },
    });
}

describe("fetchPlannedItems (BR1, BR17)", () => {
    test("AC1: R1 and flagged C show; R2 in Trash, A without the flag, and B without the flag do not", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        const b = await fixture.createFg({ sku: `${PREFIX}B` });
        const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        await fixture.setForecast(b.id, 1, 2027, { base: 10 });
        await fixture.setForecast(c.id, 1, 2027, { base: 10 });
        await prisma.item.update({ where: { id: r2.id }, data: { deleted_at: new Date() } });

        expect(await plannedSkus()).toEqual([`${PREFIX}C`, `${PREFIX}R1`]);
    });

    test("AC2: an old RM X (raw_materials, no item) never shows", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
        const oldRm = await createLegacyRm("scope-x");
        try {
            const planned = await fetchPlannedItems(prisma, {});
            expect(planned.map((item) => item.id)).not.toContain(oldRm.id);
            expect(planned.map((item) => item.sku)).not.toContain(oldRm.barcode!);
            expect(await plannedSkus()).toEqual([`${PREFIX}R1`]);
        } finally {
            await cleanupLegacyRows();
        }
    });

    test("without a need source (RM_ENGINE) every RM and every flagged FG item is planned; an unflagged FG item is not", async () => {
        await fixture.createRm({ sku: `${PREFIX}R1` });
        await fixture.createFg({ sku: `${PREFIX}B` });
        await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });

        const planned = await fetchPlannedItems(prisma, {});

        expect(planned.map((item) => item.sku).filter((sku) => sku.startsWith(PREFIX)).sort()).toEqual([`${PREFIX}C`, `${PREFIX}R1`]);
    });

    test("AC22: FO-ALK is never planned, even when an ACTIVE FG recipe uses it", async () => {
        const fo = await createSpecialRm("FO-ALK");
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: fo.id, quantity: 1 }, { componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });

        const needs = await loadItemBomNeeds(prisma, PERIOD);
        expect(needs.has(fo.id)).toBe(true);
        const planned = await fetchPlannedItems(prisma, { needItemIds: new Set(needs.keys()) });

        expect(planned.map((item) => item.sku)).not.toContain("FO-ALK");
        expect(planned.map((item) => item.sku)).toContain(`${PREFIX}R1`);
        expect((await fetchPlannedItems(prisma, {})).map((item) => item.sku)).not.toContain("FO-ALK");
    });
});

describe("resolveItemPlanningGroups (BR10, BR11)", () => {
    test("AC13: preferred supplier decides; without one the fragrance-oil category gives FFO, else FP Import", async () => {
        const existing = await prisma.itemCategory.findUnique({ where: { slug: FRAGRANCE_SLUG } });
        createdFragranceCategory = existing === null;
        const fragranceCategory = existing ?? await prisma.itemCategory.create({ data: { slug: FRAGRANCE_SLUG, name: `${PREFIX}FRAGRANCE` } });
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const r3 = await fixture.createRm({ sku: `${PREFIX}R3` });
        const r4 = await fixture.createRm({ sku: `${PREFIX}R4` });
        const r5 = await fixture.createRm({ sku: `${PREFIX}R5` });
        await prisma.item.update({ where: { id: r4.id }, data: { category_id: fragranceCategory.id } });
        await addSupplier(r1.id, "1", { fragrance: true, source: "IMPORT" });
        await addSupplier(r2.id, "2", { source: "IMPORT" });
        await addSupplier(r3.id, "3", { source: "LOCAL" });

        const items = [r1, r2, r3, r4, r5].map((row) => ({ id: row.id, sku: row.sku, type: "RM" as const, plan_purchase: false }));
        const groups = await resolveItemPlanningGroups(prisma, items);

        expect([r1, r2, r3, r4, r5].map((row) => groups.get(row.id)?.group)).toEqual(["FFO", "FP_IMPORT", "FP_LOCAL", "FFO", "FP_IMPORT"]);
        // The purchase bucket follows the supplier only; an item without a preferred supplier has none.
        expect(groups.get(r3.id)?.purchaseCategory).toBe("LOCAL");
        expect(groups.get(r5.id)?.purchaseCategory).toBeNull();
    });

    test("AC14: TESTER = flagged FG with prefix KT and RM with prefix KA-; TESTER wins over the supplier group", async () => {
        const ktp = await createSpecialFg({ sku: "KTP-GOR", planPurchase: true });
        const ktl = await createSpecialFg({ sku: "KTL-HOL" });
        const ka = await createSpecialRm("KA-0.6MM");
        await addSupplier(ka.id, "KA", { source: "LOCAL" });

        const groups = await resolveItemPlanningGroups(prisma, [
            { id: ktp.id, sku: ktp.sku, type: "FG", plan_purchase: true },
            { id: ktl.id, sku: ktl.sku, type: "FG", plan_purchase: false },
            { id: ka.id, sku: ka.sku, type: "RM", plan_purchase: false },
        ]);

        expect(groups.get(ktp.id)?.group).toBe("TESTER");
        expect(groups.get(ka.id)?.group).toBe("TESTER");
        // An FG item with the prefix but without the flag is not TESTER (and is not planned at all).
        expect(groups.get(ktl.id)?.group).not.toBe("TESTER");
        // The supplier data stays true for the purchase bucket.
        expect(groups.get(ka.id)?.purchaseCategory).toBe("LOCAL");
    });

    test("empty input reads nothing", async () => {
        expect((await resolveItemPlanningGroups(prisma, [])).size).toBe(0);
    });
});
