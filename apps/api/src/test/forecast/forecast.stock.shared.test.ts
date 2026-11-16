import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { loadLastOperationalRmStock, loadOpeningFgStock, loadOperationalRmStock, loadQcFgLotStock, loadQcRmStock } from "../../modules/application/forecast/internal/forecast.stock.shared.js";
import { deleteItems, seedItem } from "../inventory/fg/fg-item.fixture.js";

// Item master (IM8, IM13): every stock reader reads item_stocks, one balance per item, location, condition, period.
const ACTOR = "forecast.stock@test.local";
const PREFIX = "FSTK-";

async function cleanup() {
    await deleteItems({ sku: { startsWith: PREFIX } });
}

async function createFg(suffix: string) {
    return seedItem({ sku: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), name: `Stock ${suffix}`, roles: ["FG"] });
}

const period = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe("loadOpeningFgStock — GOOD item_stocks rows of the exact anchor month (rm-stock BR10)", () => {
    beforeEach(cleanup);
    afterEach(cleanup);

    test("sums the anchor-month rows of every location, ignoring earlier and later months", async () => {
        const fg = await createFg("A");
        await prisma.itemStock.createMany({
            data: [
                { item_id: fg.id, location_id: "WH-1", period_month: period("2025-12-01"), qty: 100 },
                { item_id: fg.id, location_id: "WH-1", period_month: period("2026-01-01"), qty: 150 },
                { item_id: fg.id, location_id: "WH-2", period_month: period("2025-11-01"), qty: 50 },
                { item_id: fg.id, location_id: "WH-1", period_month: period("2026-02-01"), qty: 999 },
            ],
        });

        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        // Only WH-1 has a January row; WH-2 (November) is not carried.
        expect(stock.get(fg.id)).toBe(150);
    });

    test("reads 0 when the anchor month has no row: an earlier snapshot is not carried", async () => {
        const fg = await createFg("B");
        await prisma.itemStock.create({
            data: { item_id: fg.id, location_id: "WH-1", period_month: period("2025-10-01"), qty: 30 },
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

    test("does not read the old fg_stocks table: a row there is invisible (IM16)", async () => {
        const fg = await createFg("OLD");
        const legacy = await prisma.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS count FROM "fg_stocks" WHERE fg_id = ${fg.id}`;
        expect(legacy[0]?.count).toBe(0);
        expect((await loadOpeningFgStock(prisma, [fg.id], 1, 2026)).has(fg.id)).toBe(false);
    });
});

describe("operational stock readers — condition aware (ST-08)", () => {
    const WH_PREFIX = "fstk-wh-";
    const RM_PREFIX = "FSTK-RM-";
    async function cleanupConditions() {
        await deleteItems({ sku: { startsWith: RM_PREFIX } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH_PREFIX } } });
    }
    const createRm = (suffix: string) =>
        seedItem({ sku: `${RM_PREFIX}${suffix}`, slug: `fstk-rm-${suffix.toLowerCase()}`, name: `FSTK RM ${suffix}`, roles: ["RM"] });
    beforeEach(async () => { await cleanup(); await cleanupConditions(); });
    afterEach(async () => { await cleanup(); await cleanupConditions(); });

    test("FG opening stock sums GOOD on every warehouse and outlet and ignores REJECT", async () => {
        const fg = await createFg("COND");
        await prisma.itemStock.createMany({
            data: [
                { item_id: fg.id, location_id: "WH-1", stock_condition: "GOOD", period_month: period("2026-01-01"), qty: 50 },
                { item_id: fg.id, location_id: "OUTLET-1", stock_condition: "GOOD", period_month: period("2026-01-01"), qty: 20 },
                { item_id: fg.id, location_id: "OUTLET-1", stock_condition: "REJECT", period_month: period("2026-01-01"), qty: 5 },
                { item_id: fg.id, location_id: "OUTLET-2", stock_condition: "GOOD", period_month: period("2025-12-01"), qty: 7 },
            ],
        });
        const stock = await loadOpeningFgStock(prisma, [fg.id], 1, 2026);
        expect(stock.get(fg.id)).toBe(70);
    });

    test("RM operational stock uses GOOD on non-QC warehouses for the exact month", async () => {
        const rm = await createRm("A");
        const std = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}std`, name: "FSTK STD", type: ["RAW_MATERIAL"] } });
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc`, name: "FSTK QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const october = period("2026-10-01");
        await prisma.itemStock.createMany({
            data: [
                { item_id: rm.id, location_id: std.id, stock_condition: "GOOD", period_month: october, qty: 50 },
                { item_id: rm.id, location_id: std.id, stock_condition: "HOLD", period_month: october, qty: 10 },
                { item_id: rm.id, location_id: std.id, stock_condition: "REJECT", period_month: october, qty: 5 },
                { item_id: rm.id, location_id: qc.id, stock_condition: "GOOD", period_month: october, qty: 20 },
                { item_id: rm.id, location_id: std.id, stock_condition: "GOOD", period_month: period("2026-09-01"), qty: 999 },
            ],
        });
        const stock = await loadOperationalRmStock(prisma, [rm.id], 10, 2026);
        expect(stock.get(rm.id)).toBe(50);
        expect((await loadOperationalRmStock(prisma, [], 10, 2026)).size).toBe(0);
    });

    test("README handover-to-fg BR9: RM in QC is HOLD + GOOD on QC warehouses for the exact month; REJECT is out", async () => {
        const rm = await createRm("Q");
        const std = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}std-q`, name: "FSTK STD Q", type: ["RAW_MATERIAL"] } });
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc-q`, name: "FSTK QC Q", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const october = period("2026-10-01");
        await prisma.itemStock.createMany({
            data: [
                { item_id: rm.id, location_id: qc.id, stock_condition: "HOLD", period_month: october, qty: 60 },
                { item_id: rm.id, location_id: qc.id, stock_condition: "GOOD", period_month: october, qty: 30.25 },
                { item_id: rm.id, location_id: qc.id, stock_condition: "REJECT", period_month: october, qty: 10 },
                { item_id: rm.id, location_id: std.id, stock_condition: "HOLD", period_month: october, qty: 7 },
            ],
        });
        expect((await loadQcRmStock(prisma, [rm.id], 10, 2026)).get(rm.id)).toBe(90.25);
        expect((await loadQcRmStock(prisma, [rm.id], 11, 2026)).get(rm.id)).toBeUndefined();
        expect((await loadQcRmStock(prisma, [], 10, 2026)).size).toBe(0);
    });

    test("a dual-role item has one balance: the FG and the RM reader read the same GOOD row, counted once (IM13)", async () => {
        const dual = await seedItem({ sku: `${RM_PREFIX}DUAL`, slug: "fstk-rm-dual", name: "FSTK dual", roles: ["FG", "RM"] });
        const std = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}std-dual`, name: "FSTK STD DUAL", type: ["RAW_MATERIAL"] } });
        await prisma.itemStock.create({ data: { item_id: dual.id, location_id: std.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 40, updated_by: ACTOR } });

        expect((await loadOpeningFgStock(prisma, [dual.id], 10, 2026)).get(dual.id)).toBe(40);
        expect((await loadOperationalRmStock(prisma, [dual.id], 10, 2026)).get(dual.id)).toBe(40);
    });

    test("the QC FG lot cover reads the item balance in QC less the RM lots (IM13)", async () => {
        const rm = await createRm("LOT");
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc-lot`, name: "FSTK QC LOT", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        await prisma.itemStock.create({ data: { item_id: rm.id, location_id: qc.id, stock_condition: "HOLD", period_month: period("2026-10-01"), qty: 25 } });

        expect((await loadQcFgLotStock(prisma, [rm.id], 10, 2026)).get(rm.id)).toBe(25);
        expect((await loadQcFgLotStock(prisma, [], 10, 2026)).size).toBe(0);
    });
});

describe("loadLastOperationalRmStock — last balance for a month without a stock count (rm-stock BR9)", () => {
    const WH_PREFIX = "fstk-lb-wh-";
    const RM_PREFIX = "FSTK-LB-";
    async function cleanupLast() {
        await deleteItems({ sku: { startsWith: RM_PREFIX } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WH_PREFIX } } });
    }
    beforeEach(cleanupLast);
    afterEach(cleanupLast);

    test("an RM without an operational row in the month gets the latest earlier GOOD total outside QC and its month", async () => {
        const make = (suffix: string) => seedItem({ sku: `${RM_PREFIX}${suffix}`, slug: `fstk-lb-${suffix.toLowerCase()}`, name: `FSTK LB ${suffix}`, roles: ["RM"] });
        const missing = await make("A");
        const counted = await make("B");
        const zero = await make("C");
        const kdg = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}kdg`, name: "FSTK LB KDG", type: ["RAW_MATERIAL"] } });
        const prd = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}prd`, name: "FSTK LB PRD", type: ["RAW_MATERIAL"] } });
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc`, name: "FSTK LB QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        await prisma.itemStock.createMany({
            data: [
                { item_id: missing.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-09-01"), qty: 3100 },
                { item_id: missing.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 2899 },
                { item_id: missing.id, location_id: prd.id, stock_condition: "GOOD", period_month: period("2026-09-01"), qty: 220 },
                { item_id: missing.id, location_id: kdg.id, stock_condition: "HOLD", period_month: period("2026-10-01"), qty: 40 },
                { item_id: missing.id, location_id: qc.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 15 },
                // A November HOLD or QC row is not an operational stock count.
                { item_id: missing.id, location_id: qc.id, stock_condition: "GOOD", period_month: period("2026-11-01"), qty: 9 },
                { item_id: counted.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 50 },
                { item_id: counted.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-11-01"), qty: 0 },
                { item_id: zero.id, location_id: kdg.id, stock_condition: "GOOD", period_month: period("2026-10-01"), qty: 0 },
            ],
        });

        const last = await loadLastOperationalRmStock(prisma, [missing.id, counted.id, zero.id], 11, 2026);

        expect(last.get(missing.id)).toEqual({ period_month: "2026-10", qty: 3119 });
        expect(last.has(counted.id)).toBe(false);
        expect(last.has(zero.id)).toBe(false);
        expect((await loadLastOperationalRmStock(prisma, [], 11, 2026)).size).toBe(0);
    });
});
