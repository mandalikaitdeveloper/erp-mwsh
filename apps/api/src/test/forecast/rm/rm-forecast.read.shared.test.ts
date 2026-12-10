import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryForecastRmSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import prisma from "../../../config/prisma.js";
import { NotFoundError } from "../../../lib/errors.js";
import {
    getForecastRm,
    getForecastRmDetail,
    getForecastRmOpenPo,
} from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// Item reads of RM Recommendation (S3b-1 T10, docs/modules/forecast/rm-items BR1, BR3, BR4–BR9, BR17, BR18, BR19).
// Real Postgres; the reader is called without the app. The legacy RM-keyed reads (Open PO batches, PO gaps, anchor
// groups, usage by mode) left with the RM key: see the removed-test list in the T10 report (L234).
const PREFIX = "RMRD-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-read-item@test.local";

const listQuery = (extra: Record<string, string> = {}): QueryForecastRmDTO =>
    QueryForecastRmSchema.parse({ start_month: "1", start_year: "2027", horizon: "2", take: "500", ...extra });

const mine = <T extends { sku: string }>(rows: readonly T[]): T[] => rows.filter((row) => row.sku.startsWith(PREFIX));

async function list(extra: Record<string, string> = {}) {
    const result = await getForecastRm(prisma, listQuery(extra));
    return { ...result, items: mine(result.items) };
}

async function cleanupAll(): Promise<void> {
    await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { OR: [{ item: { sku: { startsWith: PREFIX } } }, { rm: { barcode: { startsWith: PREFIX } } }] } });
    await prisma.rMNeedOverride.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.rMPlanningVisibility.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: { slug: { startsWith: "rmrd-po-" } } } });
    await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: "rmrd-po-" } } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "RMRDS" } } });
    // The legacy recipe cascades from its old FG; the old stock rows go with the old RM; the old FG goes before the old RM (Restrict).
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "rmrd-legacy-wh" } } });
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

describe("getForecastRm on items (BR1, BR3, BR19)", () => {
    test("AC1: R1 and flagged C show; R2 in Trash, A, and B without the flag do not; the row names the item (BR19)", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.createFg({ sku: `${PREFIX}B` });
        const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        await fixture.setForecast(c.id, 1, 2027, { base: 10 });
        await prisma.item.update({ where: { id: r2.id }, data: { deleted_at: new Date() } });

        const result = await list();

        expect(result.items.map((row) => row.sku).sort()).toEqual([`${PREFIX}C`, `${PREFIX}R1`]);
        const row = result.items.find((item) => item.sku === `${PREFIX}R1`);
        expect(row).toMatchObject({ item_id: r1.id, sku: `${PREFIX}R1`, item_type: "RM", uom: `${PREFIX}KG` });
        expect(row).not.toHaveProperty("rm_slug");
        expect(row).not.toHaveProperty("in_qc_quantity");
        expect(row).not.toHaveProperty("paired_fg_stock");
        expect(row).not.toHaveProperty("stock_last_balance");
        expect(result.items.find((item) => item.sku === `${PREFIX}C`)).toMatchObject({ item_id: c.id, item_type: "FG" });
    });

    test("AC2: an old RM with a recipe line and an old Work Order never shows", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        const oldRm = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}X`, slug: "rmrd-x", name: "RMRD X", updated_by: ACTOR } });
        await prisma.rMWorkOrder.create({ data: { rm_id: oldRm.id, month: 1, year: 2027, quantity: 5, created_by: ACTOR } });
        // The old RM also has its own legacy recipe line (old FG) and a legacy stock row; neither shows or changes the item result.
        const oldFg = await prisma.finishGood.create({ data: { code: `${PREFIX}OLDFG`, slug: "rmrd-oldfg", name: "RMRD OLD FG", status: "ACTIVE" } });
        await prisma.fGRecipe.create({ data: { fg_id: oldFg.id, items: { create: [{ rm_id: oldRm.id, quantity: 3 }] } } });
        const legacyWarehouse = await prisma.warehouse.create({ data: { slug: "rmrd-legacy-wh", name: "RMRD LEGACY WH", type: ["RAW_MATERIAL"] } });
        await prisma.rMStock.create({ data: { rm_id: oldRm.id, location_id: legacyWarehouse.id, stock_condition: "GOOD", period_month: new Date("2027-01-01T00:00:00.000Z"), qty: 77 } });

        const result = await list();

        expect(result.items.map((row) => row.sku)).toEqual([`${PREFIX}R1`]);
        expect(result.items[0]).toMatchObject({ item_id: r1.id, current_stock: 0, recommendation_quantity: 10 });
        // The search keeps other suites' rows out of the count; the old RM would make it 2.
        expect((await list({ search: PREFIX })).total).toBe(1);
        // The old RM matches a search on its own barcode, but it is not listed and not counted.
        const searched = await getForecastRm(prisma, listQuery({ search: `${PREFIX}X` }));
        expect(searched.total).toBe(0);
        expect(searched.items).toEqual([]);
    });

    test("AC8: flagged C need 50 and recommendation 40; stock is one live value (AC10, AC11)", async () => {
        const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: c.id, quantity: 1 }]);
        await fixture.setForecast(c.id, 1, 2027, { base: 30 });
        await fixture.setForecast(a.id, 1, 2027, { base: 20 });
        await fixture.setStock(c.id, "FG", 10);

        const row = (await list()).items.find((item) => item.sku === `${PREFIX}C`);

        expect(row?.planning?.monthly[0]?.source_need).toBe(50);
        expect(row?.current_stock).toBe(10);
        expect(row?.recommendation_quantity).toBe(40);
        expect(row?.planning?.source).toBe("FG_BOM");
    });

    test("AC9: C safety 9 (own line 5 plus A's line 4) gives recommendation 49", async () => {
        const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: c.id, quantity: 1 }]);
        await fixture.setForecast(c.id, 1, 2027, { base: 30 });
        await fixture.setForecast(a.id, 1, 2027, { base: 20 });
        await fixture.setStock(c.id, "FG", 10);
        await fixture.setSafety(c.id, 1, 2027, { quantity: 5 });
        await fixture.setSafety(a.id, 1, 2027, { quantity: 4 });

        const row = (await list()).items.find((item) => item.sku === `${PREFIX}C`);

        expect(row?.planning?.safety_stock).toBe(9);
        expect(row?.recommendation_quantity).toBe(49);
    });

    test("AC12: an old RM with an open PO of 100 and an RM item with the same SKU: Open PO of the item is 0", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        const oldRm = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}R1-OLD`, slug: "rmrd-r1-old", name: "RMRD R1 OLD", updated_by: ACTOR } });
        const supplier = await prisma.supplier.create({ data: { code: "RMRDS1", name: "RMRD S1", slug: "rmrds1", source: "LOCAL" } });
        await prisma.purchaseOrder.create({
            data: {
                slug: "rmrd-po-1", po_number: "PO-RMRD-1", supplier_id: supplier.id, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1,
                po_date: new Date("2027-01-02T00:00:00.000Z"), total_amount: 100_000, total_amount_idr: 100_000, supplier_payable_amount: 100_000,
                supplier_payable_amount_idr: 100_000, created_by: ACTOR, updated_by: ACTOR,
                items: { create: [{ slug: "rmrd-po-1-item", rm_id: oldRm.id, rm_code_snapshot: oldRm.barcode, rm_name_snapshot: oldRm.name, ordered_qty: 100, manual_qty: 100, unit_price: 1000 }] },
            },
        });

        const row = (await list()).items.find((item) => item.sku === `${PREFIX}R1`);
        const detail = await getForecastRmDetail(prisma, r1.id, 1, 2027, 2);
        const drillDown = await getForecastRmOpenPo(prisma, r1.id, { month: 1, year: 2027, page: 1, take: 25 });

        expect(row?.open_po_quantity).toBe(0);
        expect(row?.open_po_monthly).toEqual([]);
        expect(detail.open_po_quantity).toBe(0);
        expect(drillDown).toMatchObject({ items: [], total: 0 });
    });

    test("AC10, AC11: stock is the live GOOD balance over live Warehouses; no balance row reads 0", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        await fixture.setStock(r1.id, "RM", 50);
        await fixture.setStock(r1.id, "RM", 7, "HOLD");
        await fixture.setStock(r1.id, "RM", 4, "REJECT");

        const rows = (await list()).items;

        expect(rows.find((row) => row.sku === `${PREFIX}R1`)?.current_stock).toBe(50);
        expect(rows.find((row) => row.sku === `${PREFIX}R2`)?.current_stock).toBe(0);
    });

    test("AC22: the excluded SKU FO-ALK never shows", async () => {
        const fo = await prisma.item.findFirst({ where: { sku: "FO-ALK" }, select: { id: true } });
        if (fo) return; // a shared dev row would make the assertion depend on foreign data
        const created = await fixture.createRm({ sku: "FO-ALK" });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: created.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });

        const result = await getForecastRm(prisma, listQuery());

        expect(result.items.some((row) => row.sku === "FO-ALK")).toBe(false);
        await prisma.productionRecipe.deleteMany({ where: { item_id: a.id } });
        await prisma.item.deleteMany({ where: { id: created.id } });
    });
});

describe("getForecastRm filters, sort, and pages", () => {
    async function seedThree() {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R3` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r3 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }, { componentId: r2.id, quantity: 3 }, { componentId: r3.id, quantity: 2 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });
        return { r1, r2, r3 };
    }

    test("sortBy=sku orders by SKU and sortOrder flips it", async () => {
        await seedThree();

        const asc = (await list({ sortBy: "sku", sortOrder: "asc" })).items.map((row) => row.sku);
        const desc = (await list({ sortBy: "sku", sortOrder: "desc" })).items.map((row) => row.sku);

        expect(asc).toEqual([`${PREFIX}R1`, `${PREFIX}R2`, `${PREFIX}R3`]);
        expect(desc).toEqual([`${PREFIX}R3`, `${PREFIX}R2`, `${PREFIX}R1`]);
    });

    test("search matches the name and the SKU prefix; a LIKE wildcard matches literally", async () => {
        await seedThree();

        expect((await list({ search: "R2" })).items.map((row) => row.sku)).toEqual([`${PREFIX}R2`]);
        expect((await list({ search: "%" })).items).toEqual([]);
    });

    test("total counts the filtered set across pages", async () => {
        await seedThree();

        const first = await getForecastRm(prisma, listQuery({ take: "2", page: "1", sortBy: "sku", search: PREFIX }));
        const second = await getForecastRm(prisma, listQuery({ take: "2", page: "2", sortBy: "sku", search: PREFIX }));

        expect(first.total).toBe(3);
        expect(first.items.map((row) => row.sku)).toEqual([`${PREFIX}R1`, `${PREFIX}R2`]);
        expect(second.items.map((row) => row.sku)).toEqual([`${PREFIX}R3`]);
    });

    test("the category filter keeps only the chosen categories; an unknown slug matches nothing", async () => {
        await seedThree();
        const category = await prisma.itemCategory.findFirstOrThrow({ where: { slug: { startsWith: `${PREFIX.toLowerCase()}kategori-rm` } } });

        expect((await list({ category_slugs: category.slug })).items).toHaveLength(3);
        expect((await list({ category_slugs: "tidak-ada" })).items).toEqual([]);
    });

    test("the report scope: a stale selection answers 409, a valid selection returns those items only", async () => {
        const { r2 } = await seedThree();

        const selected = await getForecastRm(prisma, listQuery(), { selected: [r2.id], maxRows: 100 });
        await expect(getForecastRm(prisma, listQuery(), { selected: [r2.id, "00000000-0000-4000-8000-000000000000"], maxRows: 100 }))
            .rejects.toThrow("Pilihan data berubah");

        expect(selected.items.map((row) => row.sku)).toEqual([`${PREFIX}R1`]);
    });
});

describe("getForecastRmDetail (BR1, BR19)", () => {
    test("an RM item reads the same row as the list", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 2 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });

        const detail = await getForecastRmDetail(prisma, r1.id, 1, 2027, 2);
        const row = (await list()).items.find((item) => item.sku === `${PREFIX}R1`);

        expect(detail.item_id).toBe(r1.id);
        expect(detail.recommendation_quantity).toBe(20);
        expect(row).toBeDefined();
        expect(detail).toEqual(row as typeof detail);
    });

    test("an unknown id and an FG item without the flag answer 404", async () => {
        const b = await fixture.createFg({ sku: `${PREFIX}B` });

        await expect(getForecastRmDetail(prisma, "00000000-0000-4000-8000-000000000000", 1, 2027, 2)).rejects.toBeInstanceOf(NotFoundError);
        await expect(getForecastRmDetail(prisma, b.id, 1, 2027, 2)).rejects.toBeInstanceOf(NotFoundError);
        await expect(getForecastRmOpenPo(prisma, b.id, { month: 1, year: 2027, page: 1, take: 25 })).rejects.toBeInstanceOf(NotFoundError);
    });

    test("BR1: a planned RM item without a need source answers 404 on the detail; with a need it answers 200", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
        await fixture.setForecast(a.id, 1, 2027, { base: 10 });

        await expect(getForecastRmDetail(prisma, r2.id, 1, 2027, 2)).rejects.toBeInstanceOf(NotFoundError);
        expect((await getForecastRmDetail(prisma, r1.id, 1, 2027, 2)).item_id).toBe(r1.id);
    });

    test("an item in Trash answers 404", async () => {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        await prisma.item.update({ where: { id: r1.id }, data: { deleted_at: new Date() } });

        await expect(getForecastRmDetail(prisma, r1.id, 1, 2027, 2)).rejects.toBeInstanceOf(NotFoundError);
    });
});

// RM_ENGINE reads (S3b-2 T12): FG Forecast inactive. The need is the stored item `rm_forecasts` row; the usage history
// and the safety window average come from the item usage (issuance-mode BR8, BR9 on items); old RM rows never count (BR3).
describe("RM_ENGINE read: FG Forecast inactive (BR3, BR22–BR24, issuance-mode BR8–BR10)", () => {
    beforeEach(async () => {
        await fixture.pinSetting({ fgForecastActive: false });
    });

    /** R1 with usage 80 in 2026-12 (own issuance 30 + 10, FG A issuance 20 × line 2) and stored need 120 and 80. */
    async function seedEngineItem() {
        const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 2 }]);
        await fixture.addIssuance(r1.id, { year: 2026, month: 12 }, 30, { itemType: "RM", channel: "1" });
        await fixture.addIssuance(r1.id, { year: 2026, month: 12 }, 10, { itemType: "RM", channel: "2" });
        await fixture.addIssuance(a.id, { year: 2026, month: 12 }, 20);
        await fixture.setRmForecast(r1.id, "RM", 1, 2027, { base: 100, final: 120 });
        await fixture.setRmForecast(r1.id, "RM", 2, 2027, { base: 80 });
        return { r1, a };
    }

    test("AC32: an old RM X row and an item R1 row for 2027-01: only R1 shows, and the total counts only R1", async () => {
        const { r1 } = await seedEngineItem();
        const oldRm = await prisma.rawMaterial.create({ data: { barcode: `${PREFIX}X`, slug: "rmrd-x", name: `${PREFIX}X`, updated_by: ACTOR } });
        await prisma.rMForecast.create({
            data: {
                rm_id: oldRm.id, month: 1, year: 2027, base_forecast: 999, final_forecast: 999,
                forecast_for: new Date("2027-01-01T00:00:00.000Z"), generated_in: new Date("2027-01-01T00:00:00.000Z"),
            },
        });

        const result = await getForecastRm(prisma, listQuery({ search: PREFIX }));

        expect(result.total).toBe(1);
        expect(result.items.map((row) => row.sku)).toEqual([`${PREFIX}R1`]);
        expect(result.items[0]).toMatchObject({ item_id: r1.id, total_forecast: 200 });
    });

    test("the row is the RM_ENGINE row: monthly_data of the item rows, usage history, and BR9 safety (regular = the window average)", async () => {
        await seedEngineItem();

        const row = (await list({ search: PREFIX })).items.find((item) => item.sku === `${PREFIX}R1`);

        expect(row?.planning?.source).toBe("RM_ENGINE");
        expect(row?.monthly_data.map((month) => month.final_forecast)).toEqual([120, 80]);
        expect(row?.monthly_data.map((month) => month.base_forecast)).toEqual([100, 80]);
        // Usage 80 in 2026-12 only; the window is 4 months (2026-09..2026-12), so the average is 20.
        expect(row?.effective_safety_stock).toBe(20);
        expect(row?.planning?.safety_stock).toBe(20);
        expect(row?.recipe_safety_stock_avg).toBe(20);
        expect(row?.total_need).toBe(200);
        expect(row?.recommendation_quantity).toBe(220);
        expect(row?.open_po_quantity).toBe(0);
    });

    test("issuance-mode BR10: the usage history shows one total per month with the issuance part and the BOM part", async () => {
        await seedEngineItem();

        const row = (await list({ search: PREFIX })).items.find((item) => item.sku === `${PREFIX}R1`);
        const december = row?.sales_history.find((entry) => entry.year === 2026 && entry.month === 12);
        const november = row?.sales_history.find((entry) => entry.year === 2026 && entry.month === 11);

        expect(december).toMatchObject({ actual_sales: 80, rm_issuance: 40, bom_usage: 40 });
        expect(november).toMatchObject({ actual_sales: 0, rm_issuance: 0, bom_usage: 0 });
    });

    test("issuance-mode BR9: an Others item takes the window average × % Safety", async () => {
        const { r1 } = await seedEngineItem();
        await prisma.item.update({ where: { id: r1.id }, data: { is_others: true } });
        await fixture.setSafetyPercentage(r1.id, "RM", 50);

        const row = (await list({ search: PREFIX, is_others: "true" })).items.find((item) => item.sku === `${PREFIX}R1`);

        expect(row?.effective_safety_stock).toBe(10);
        expect(row?.planning?.safety_stock).toBe(10);
        expect(row?.recommendation_quantity).toBe(210);
    });

    test("a planned item without a stored row: need 0, and its usage still gives the safety", async () => {
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });
        await fixture.addIssuance(r2.id, { year: 2026, month: 12 }, 8, { itemType: "RM" });

        const row = (await list({ search: PREFIX })).items.find((item) => item.sku === `${PREFIX}R2`);

        expect(row?.total_need).toBe(0);
        expect(row?.effective_safety_stock).toBe(2);
        expect(row?.recommendation_quantity).toBe(2);
    });

    test("a flagged FG item is planned too: its usage is its own issuance plus its use as a component (BR24)", async () => {
        const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
        const a = await fixture.createFg({ sku: `${PREFIX}A` });
        await fixture.setRecipe(a.id, [{ componentId: c.id, quantity: 1 }]);
        await fixture.addIssuance(c.id, { year: 2026, month: 12 }, 15);
        await fixture.addIssuance(a.id, { year: 2026, month: 12 }, 5);
        await fixture.setRmForecast(c.id, "FG", 1, 2027, { base: 40 });

        const row = (await list({ search: PREFIX })).items.find((item) => item.sku === `${PREFIX}C`);

        expect(row).toMatchObject({ item_type: "FG", total_need: 40, effective_safety_stock: 5 });
        expect(row?.sales_history.find((entry) => entry.year === 2026 && entry.month === 12)).toMatchObject({ actual_sales: 20 });
    });

    test("Sementara (temporary_view) reads the same stored rows and the same usage", async () => {
        await seedEngineItem();

        const normal = (await list({ search: PREFIX })).items.find((item) => item.sku === `${PREFIX}R1`);
        const temporary = (await list({ search: PREFIX, temporary_view: "true" })).items.find((item) => item.sku === `${PREFIX}R1`);

        expect(temporary).toBeDefined();
        expect(temporary).toEqual(normal as NonNullable<typeof normal>);
    });

    test("the detail read answers 200 with the same row as the list, with and without a stored row", async () => {
        const { r1 } = await seedEngineItem();
        const r2 = await fixture.createRm({ sku: `${PREFIX}R2` });

        const detail = await getForecastRmDetail(prisma, r1.id, 1, 2027, 2);
        const row = (await list({ search: PREFIX })).items.find((item) => item.sku === `${PREFIX}R1`);
        const bare = await getForecastRmDetail(prisma, r2.id, 1, 2027, 2);

        expect(detail).toEqual(row as NonNullable<typeof row>);
        expect(bare).toMatchObject({ item_id: r2.id, total_need: 0 });
        await expect(getForecastRmDetail(prisma, "00000000-0000-4000-8000-000000000000", 1, 2027, 2)).rejects.toBeInstanceOf(NotFoundError);
    });

    test("the default order is the usage of the month before the read period, largest first (issuance-mode BR9)", async () => {
        const low = await fixture.createRm({ sku: `${PREFIX}LOW` });
        const high = await fixture.createRm({ sku: `${PREFIX}HIGH` });
        await fixture.addIssuance(low.id, { year: 2026, month: 12 }, 5, { itemType: "RM" });
        await fixture.addIssuance(high.id, { year: 2026, month: 12 }, 50, { itemType: "RM" });
        // An older month does not count for the order.
        await fixture.addIssuance(low.id, { year: 2026, month: 11 }, 500, { itemType: "RM" });

        const result = await list({ search: PREFIX });

        expect(result.items.map((row) => row.sku)).toEqual([`${PREFIX}HIGH`, `${PREFIX}LOW`]);
    });
});
