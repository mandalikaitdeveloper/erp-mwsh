import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryForecastRmSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { getForecastRm } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// The item scope of the Recommendation list (S3b-1 T10, BR1, BR3, BR10, BR11, BR16). Real Postgres.
// Removed with the RM key (L234): `fetchRmPlanningScope` (SQL base CTE, demand order, anchor TESTER order), `fetchPlanningGroupMap`
// (legacy, tested through Prodev and Discontinue), the Others BR11 inactive paths, and the search-wildcard SQL test (the item
// search runs in memory and the read test covers a literal `%`).
const PREFIX = "RMSC-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-scope@test.local";
const SUPPLIER_PREFIX = "RMSCS";

const query = (extra: Record<string, string> = {}): QueryForecastRmDTO =>
    QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "2", take: "500", sortBy: "sku", ...extra });
const skus = async (extra: Record<string, string> = {}) =>
    (await getForecastRm(prisma, query(extra))).items.map((row) => row.sku).filter((sku) => sku.startsWith(PREFIX));

async function cleanupAll(): Promise<void> {
    await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMRecommendationCorrection.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.itemSupplier.deleteMany({ where: { supplier: { code: { startsWith: SUPPLIER_PREFIX } } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: SUPPLIER_PREFIX } } });
    await fixture.cleanup();
}

beforeEach(async () => {
    await cleanupAll();
    await fixture.pinSetting();
});
afterEach(async () => {
    await cleanupAll();
    await fixture.restoreSetting();
});

async function seedItems() {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 1 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 10 });
    return { r1, r2 };
}

describe("group filters (BR10, BR11)", () => {
    test("AC13: preferred suppliers decide FFO, FP_IMPORT, and FP_LOCAL; no supplier takes the category default", async () => {
        const { r1, r2 } = await seedItems();
        for (const [item, code, source, fragrance] of [[r1, "1", "LOCAL", false], [r2, "2", "IMPORT", true]] as const) {
            const supplier = await prisma.supplier.create({ data: { code: `${SUPPLIER_PREFIX}${code}`, name: `S${code}`, slug: `${SUPPLIER_PREFIX}${code}`.toLowerCase(), source, is_fragrance: fragrance } });
            await prisma.itemSupplier.create({ data: { item_id: item.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
        }

        expect(await skus({ group: "FP_LOCAL" })).toEqual([`${PREFIX}R1`]);
        expect(await skus({ group: "FFO" })).toEqual([`${PREFIX}R2`]);
        expect(await skus({ group: "FP_IMPORT" })).toEqual([]);
    });

    test("AC14: the TESTER list holds flagged KT FG items and KA- RM items, KA first; KA is not in FP_LOCAL", async () => {
        const ka = await fixture.createRm({ sku: "KA-0.6MM" });
        const ktp = await fixture.createFg({ sku: "KTP-GOR", planPurchase: true });
        const ktl = await fixture.createFg({ sku: "KTL-HOL" });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(ktp.id, [{ componentId: ka.id, quantity: 1 }]);
        await fixture.setRecipe(a.id, [{ componentId: ktl.id, quantity: 1 }]);
        await fixture.setForecast(ktp.id, 1, 2027, { base: 464 });
        await fixture.setForecast(a.id, 1, 2027, { base: 5 });
        const supplier = await prisma.supplier.create({ data: { code: `${SUPPLIER_PREFIX}9`, name: "S9", slug: "rmscs9", source: "LOCAL" } });
        await prisma.itemSupplier.create({ data: { item_id: ka.id, supplier_id: supplier.id, unit_price: 1, currency: "IDR", is_preferred: true } });
        try {
            const tester = (await getForecastRm(prisma, query({ group: "TESTER" }))).items.map((row) => row.sku);
            const local = (await getForecastRm(prisma, query({ group: "FP_LOCAL" }))).items.map((row) => row.sku);

            expect(tester.filter((sku) => ["KA-0.6MM", "KTP-GOR", "KTL-HOL"].includes(sku))).toEqual(["KA-0.6MM", "KTP-GOR"]);
            expect(local).not.toContain("KA-0.6MM");
        } finally {
            await prisma.itemSupplier.deleteMany({ where: { item_id: ka.id } });
            await prisma.supplier.deleteMany({ where: { id: supplier.id } });
            await prisma.productionRecipe.deleteMany({ where: { item_id: { in: [ktp.id, a.id] } } });
            await prisma.forecast.deleteMany({ where: { item_id: { in: [ktp.id, a.id] } } });
            await prisma.finishGoodForecastParam.deleteMany({ where: { item_id: { in: [ktp.id, ktl.id] } } });
            await prisma.item.deleteMany({ where: { id: { in: [ka.id, ktp.id, ktl.id] } } });
        }
    });
});

describe("Status WO filter and visibility (BR13, BR16)", () => {
    test("the Work Order review filter applies before pagination, for the anchor period only", async () => {
        const { r1, r2 } = await seedItems();
        await prisma.rMWorkOrder.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, quantity: 5, status: "APPROVED", created_by: ACTOR } });
        await prisma.rMWorkOrder.create({ data: { item_id: r2.id, item_type: "RM", month: 2, year: 2027, quantity: 5, created_by: ACTOR } });

        expect(await skus({ work_order_review: "APPROVED" })).toEqual([`${PREFIX}R1`]);
        expect(await skus({ work_order_review: "EMPTY" })).toEqual([`${PREFIX}R2`]);
    });

    test("a hidden month hides only that month; the visible filter keeps items without a row", async () => {
        const { r1 } = await seedItems();
        await prisma.rMPlanningVisibility.create({ data: { item_id: r1.id, item_type: "RM", month: 1, year: 2027, hidden_at: new Date(), hidden_by: ACTOR } });
        await prisma.rMPlanningVisibility.create({ data: { item_id: r1.id, item_type: "RM", month: 12, year: 2026, hidden_at: new Date(), hidden_by: ACTOR } });

        expect(await skus({ visibility: "VISIBLE" })).toEqual([`${PREFIX}R2`]);
        expect(await skus({ visibility: "HIDDEN" })).toEqual([`${PREFIX}R1`]);
        expect(await skus({ visibility: "VISIBLE", start_month: "3" })).toEqual([`${PREFIX}R1`, `${PREFIX}R2`]);
    });

    test("an old RM Work Order never counts for an item with the same SKU (BR3)", async () => {
        await seedItems();
        const oldRm = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}R1`, slug: "rmsc-r1", name: "old", updated_by: ACTOR } });
        await prisma.rMWorkOrder.create({ data: { rm_id: oldRm.id, month: 1, year: 2027, quantity: 5, status: "APPROVED", created_by: ACTOR } });
        try {
            expect(await skus({ work_order_review: "APPROVED" })).toEqual([]);
        } finally {
            await prisma.rMWorkOrder.deleteMany({ where: { rm_id: oldRm.id } });
            await prisma.rawMaterial.deleteMany({ where: { id: oldRm.id } });
        }
    });
});
