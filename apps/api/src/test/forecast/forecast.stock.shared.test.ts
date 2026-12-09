import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { itemForecastFixture } from "./fixtures/item-forecast.fixture.js";
import { loadLastOperationalRmStock, loadLiveItemStock, loadLiveStockOfItems, loadOpeningFgStock, loadOperationalRmStock, loadQcRmStock } from "../../modules/application/forecast/internal/forecast.stock.shared.js";

const ACTOR = "forecast.stock@test.local";
const PREFIX = "FSTK-";

async function cleanup() {
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
}

async function createFg(suffix: string) {
    return prisma.finishGood.create({
        data: {
            code: `${PREFIX}${suffix}`,
            slug: `${PREFIX}${suffix}`.toLowerCase(),
            name: `Stock ${suffix}`,
            updated_by: ACTOR,
        },
    });
}

const period = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("loadOpeningFgStock — GOOD rows of the exact anchor month (rm-stock BR10)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("sums the anchor-month rows of every location, ignoring earlier and later months", async () => {
        const fg = await createFg("A");
        await prisma.fGStock.createMany({
            data: [
                { fg_id: fg.id, location_id: "WH-1", period_month: period("2025-12-01"), qty: 100 },
                { fg_id: fg.id, location_id: "WH-1", period_month: period("2026-01-01"), qty: 150 },
                { fg_id: fg.id, location_id: "WH-2", period_month: period("2025-11-01"), qty: 50 },
                { fg_id: fg.id, location_id: "WH-1", period_month: period("2026-02-01"), qty: 999 },
            ],
        });

        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        // Only WH-1 has a January row; WH-2 (November) is not carried.
        expect(stock.get(fg.id)).toBe(150);
    });

    test("reads 0 when the anchor month has no row: an earlier snapshot is not carried", async () => {
        const fg = await createFg("B");
        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: "WH-1", period_month: period("2025-10-01"), qty: 30 },
        });

        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        expect(stock.get(fg.id) ?? 0).toBe(0);
    });

    test("omits FGs with no stock row and handles empty input", async () => {
        const fg = await createFg("C");
        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        expect(stock.has(fg.id)).toBe(false);
        expect((await loadOpeningFgStock(prisma, [], 1, 2026)).size).toBe(0);
    });
});

describe("operational stock readers — condition aware (ST-08)", () => {
    const WH_PREFIX = "fstk-wh-";
    const RM_PREFIX = "FSTK-RM-";
    async function cleanupConditions() {
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH_PREFIX } } });
    }
    beforeEach(async () => { await cleanup(); await cleanupConditions(); });
    afterEach(async () => { await cleanup(); await cleanupConditions(); });

    test("FG opening stock sums GOOD on every warehouse and outlet and ignores REJECT", async () => {
        const fg = await createFg("COND");
        await prisma.fGStock.createMany({
            data: [
                { fg_id: fg.id, location_id: "WH-1", stock_condition: "GOOD", period_month: period("2026-01-01"), qty: 50 },
                { fg_id: fg.id, location_id: "OUTLET-1", stock_condition: "GOOD", period_month: period("2026-01-01"), qty: 20 },
                { fg_id: fg.id, location_id: "OUTLET-1", stock_condition: "REJECT", period_month: period("2026-01-01"), qty: 5 },
                { fg_id: fg.id, location_id: "OUTLET-2", stock_condition: "GOOD", period_month: period("2025-12-01"), qty: 7 },
            ],
        });
        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        expect(stock.get(fg.id)).toBe(70);
    });

    test("RM operational stock uses GOOD on non-QC warehouses for the exact month", async () => {
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}A`, slug: "fstk-rm-a", name: "FSTK RM A" } });
        const std = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}std`, name: "FSTK STD", type: ["RAW_MATERIAL"] } });
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc`, name: "FSTK QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const october = period("2026-10-01");
        await prisma.rMStock.createMany({
            data: [
                { rm_id: rm.id, location_id: std.id, stock_condition: "GOOD", period_month: october, qty: 50 },
                { rm_id: rm.id, location_id: std.id, stock_condition: "HOLD", period_month: october, qty: 10 },
                { rm_id: rm.id, location_id: std.id, stock_condition: "REJECT", period_month: october, qty: 5 },
                { rm_id: rm.id, location_id: qc.id, stock_condition: "GOOD", period_month: october, qty: 20 },
                { rm_id: rm.id, location_id: std.id, stock_condition: "GOOD", period_month: period("2026-09-01"), qty: 999 },
            ],
        });
        const stock = await loadOperationalRmStock(prisma, [rm.id], 10, 2026);
        expect(stock.get(rm.id)).toBe(50);
        expect((await loadOperationalRmStock(prisma, [], 10, 2026)).size).toBe(0);
    });

    test("README handover-to-fg BR9: RM in QC is HOLD + GOOD on QC warehouses for the exact month; REJECT is out", async () => {
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}Q`, slug: "fstk-rm-q", name: "FSTK RM Q" } });
        const std = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}std-q`, name: "FSTK STD Q", type: ["RAW_MATERIAL"] } });
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc-q`, name: "FSTK QC Q", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const october = period("2026-10-01");
        await prisma.rMStock.createMany({
            data: [
                { rm_id: rm.id, location_id: qc.id, stock_condition: "HOLD", period_month: october, qty: 60 },
                { rm_id: rm.id, location_id: qc.id, stock_condition: "GOOD", period_month: october, qty: 30.25 },
                { rm_id: rm.id, location_id: qc.id, stock_condition: "REJECT", period_month: october, qty: 10 },
                { rm_id: rm.id, location_id: std.id, stock_condition: "HOLD", period_month: october, qty: 7 },
            ],
        });
        expect((await loadQcRmStock(prisma, [rm.id], 10, 2026)).get(rm.id)).toBe(90.25);
        expect((await loadQcRmStock(prisma, [rm.id], 11, 2026)).get(rm.id)).toBeUndefined();
        expect((await loadQcRmStock(prisma, [], 10, 2026)).size).toBe(0);
    });
});

describe("loadLastOperationalRmStock — last balance for a month without a stock count (rm-stock BR9)", () => {
    const WH_PREFIX = "fstk-lb-wh-";
    const RM_PREFIX = "FSTK-LB-";
    async function cleanupLast() {
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH_PREFIX } } });
    }
    beforeEach(cleanupLast);
    afterEach(cleanupLast);

    test("an RM without an operational row in the month gets the latest earlier GOOD total outside QC and its month", async () => {
        const missing = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}A`, slug: "fstk-lb-a", name: "FSTK LB A" } });
        const counted = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}B`, slug: "fstk-lb-b", name: "FSTK LB B" } });
        const zero = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}C`, slug: "fstk-lb-c", name: "FSTK LB C" } });
        const kdg = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}kdg`, name: "FSTK LB KDG", type: ["RAW_MATERIAL"] } });
        const prd = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}prd`, name: "FSTK LB PRD", type: ["RAW_MATERIAL"] } });
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc`, name: "FSTK LB QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        await prisma.rMStock.createMany({
            data: [
                { rm_id: missing.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-09-01"), qty: 3100 },
                { rm_id: missing.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 2899 },
                { rm_id: missing.id, location_id: prd.id, stock_condition: "GOOD", period_month: period("2026-09-01"), qty: 220 },
                { rm_id: missing.id, location_id: kdg.id, stock_condition: "HOLD", period_month: period("2026-10-01"), qty: 40 },
                { rm_id: missing.id, location_id: qc.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 15 },
                // A November HOLD or QC row is not an operational stock count.
                { rm_id: missing.id, location_id: qc.id, stock_condition: "GOOD", period_month: period("2026-11-01"), qty: 9 },
                { rm_id: counted.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 50 },
                { rm_id: counted.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-11-01"), qty: 0 },
                { rm_id: zero.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 0 },
            ],
        });

        const last = await loadLastOperationalRmStock(prisma, [missing.id, counted.id, zero.id], 11, 2026);

        expect(last.get(missing.id)).toEqual({ period_month: "2026-10", qty: 3119 });
        expect(last.has(counted.id)).toBe(false);
        expect(last.has(zero.id)).toBe(false);
        expect((await loadLastOperationalRmStock(prisma, [], 11, 2026)).size).toBe(0);
    });
});

// S8 BR3 (README AC3, AC4, AC5, ADR 0023): the stock of an FG item is its live GOOD balance over the live Warehouses.
describe("loadLiveItemStock — live GOOD balance at Warehouses (BR3)", () => {
    const fixture = itemForecastFixture({ prefix: "FSTKI-" });
    beforeEach(fixture.cleanup);
    afterEach(fixture.cleanup);

    test("AC3: sums GOOD over every Warehouse and ignores outlets and RETURN", async () => {
        const item = await fixture.createFgItem({ suffix: "A" });
        const w1 = await fixture.createWarehouse("1");
        const w2 = await fixture.createWarehouse("2");
        const outlet = await fixture.createOutlet("O1");
        await fixture.setWarehouseStock(item.id, w1.id, 50);
        await fixture.setWarehouseStock(item.id, w2.id, 30);
        await fixture.setOutletStock(item.id, outlet.id, 20);
        await fixture.setWarehouseStock(item.id, w1.id, 5, "RETURN");

        const stock = await loadLiveItemStock(prisma, [item.id]);

        expect(stock.get(item.id)).toBe(80);
    });

    test("AC3: REJECT and HOLD do not count", async () => {
        const item = await fixture.createFgItem({ suffix: "B" });
        const w1 = await fixture.createWarehouse("1");
        await fixture.setWarehouseStock(item.id, w1.id, 7);
        await fixture.setWarehouseStock(item.id, w1.id, 9, "REJECT");
        await fixture.setWarehouseStock(item.id, w1.id, 11, "HOLD");

        expect((await loadLiveItemStock(prisma, [item.id])).get(item.id)).toBe(7);
    });

    test("AC4: an item without a balance row reads 0", async () => {
        const item = await fixture.createFgItem({ suffix: "C" });

        const stock = await loadLiveItemStock(prisma, [item.id]);

        expect(stock.get(item.id) ?? 0).toBe(0);
        expect((await loadLiveItemStock(prisma, [])).size).toBe(0);
    });

    test("AC5: the QC Warehouse and Dalam Perjalanan count", async () => {
        const item = await fixture.createFgItem({ suffix: "D" });
        const qc = await fixture.createWarehouse("qc", "QC_INCOMING");
        const inTransit = await fixture.createWarehouse("transit", "IN_TRANSIT");
        await fixture.setWarehouseStock(item.id, qc.id, 10);
        await fixture.setWarehouseStock(item.id, inTransit.id, 4);

        expect((await loadLiveItemStock(prisma, [item.id])).get(item.id)).toBe(14);
    });

    test("a Warehouse in Trash does not count, and each item reads its own balance", async () => {
        const first = await fixture.createFgItem({ suffix: "E1" });
        const second = await fixture.createFgItem({ suffix: "E2" });
        const live = await fixture.createWarehouse("live");
        const trashed = await fixture.createWarehouse("trashed", "STANDARD", true);
        await fixture.setWarehouseStock(first.id, live.id, 3);
        await fixture.setWarehouseStock(first.id, trashed.id, 100);
        await fixture.setWarehouseStock(second.id, live.id, 8);

        const stock = await loadLiveItemStock(prisma, [first.id, second.id]);

        expect(Object.fromEntries(stock)).toEqual({ [first.id]: 3, [second.id]: 8 });
    });
});

// S3b-1 BR8 (AC10, AC11): the stock of any item (RM or FG) is its live GOOD balance over the live Warehouses.
describe("loadLiveStockOfItems — live GOOD balance of RM and FG items (BR8)", () => {
    const fixture = itemForecastFixture({ prefix: "FSTKA-" });
    const cleanupAll = async () => {
        await fixture.cleanup();
        await prisma.itemCategory.deleteMany({ where: { slug: "fstka-rm" } });
        await prisma.unit.deleteMany({ where: { slug: "fstka-kg" } });
    };
    beforeEach(cleanupAll);
    afterEach(cleanupAll);

    async function createRmItem(suffix: string) {
        const category = await prisma.itemCategory.upsert({ where: { slug: "fstka-rm" }, create: { slug: "fstka-rm", name: "FSTKA RM" }, update: {} });
        const unit = await prisma.unit.upsert({ where: { slug: "fstka-kg" }, create: { slug: "fstka-kg", name: "FSTKA KG" }, update: {} });
        return prisma.item.create({
            data: { sku: `FSTKA-${suffix}`, type: "RM", name: `RM ${suffix}`, category_id: category.id, unit_id: unit.id, updated_by: ACTOR },
            select: { id: true },
        });
    }

    const balance = (itemId: string, warehouseId: string, qty: number, condition: "GOOD" | "HOLD" | "REJECT") =>
        prisma.itemStockBalance.create({ data: { item_id: itemId, item_type: "RM", warehouse_id: warehouseId, stock_condition: condition, qty } });

    test("AC10: R1 = GOOD 50 + GOOD 20 at QC + GOOD 3 in transit = 73; HOLD and REJECT do not count", async () => {
        const r1 = await createRmItem("R1");
        const w1 = await fixture.createWarehouse("1");
        const qc = await fixture.createWarehouse("qc", "QC_INCOMING");
        const inTransit = await fixture.createWarehouse("transit", "IN_TRANSIT");
        await balance(r1.id, w1.id, 50, "GOOD");
        await balance(r1.id, qc.id, 20, "GOOD");
        await balance(r1.id, qc.id, 7, "HOLD");
        await balance(r1.id, inTransit.id, 3, "GOOD");
        await balance(r1.id, w1.id, 4, "REJECT");

        expect((await loadLiveStockOfItems(prisma, [r1.id])).get(r1.id)).toBe(73);
    });

    test("AC11: an item without a balance row has no entry; empty input reads nothing; FG and RM read in one call", async () => {
        const r1 = await createRmItem("R2");
        const fg = await fixture.createFgItem({ suffix: "F1" });
        const w1 = await fixture.createWarehouse("1");
        await fixture.setWarehouseStock(fg.id, w1.id, 6);

        const stock = await loadLiveStockOfItems(prisma, [r1.id, fg.id]);

        expect(stock.get(r1.id) ?? 0).toBe(0);
        expect(stock.get(fg.id)).toBe(6);
        expect((await loadLiveStockOfItems(prisma, [])).size).toBe(0);
    });
});
