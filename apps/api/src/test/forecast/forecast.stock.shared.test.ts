import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { loadLastOperationalRmStock, loadOpeningFgStock, loadOperationalRmStock, loadQcRmStock } from "../../modules/application/forecast/internal/forecast.stock.shared.js";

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

    test("handover-to-fg BR9, lot-release BR21: RM in QC is the newest HOLD + GOOD up to the month per QC warehouse; REJECT is out", async () => {
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${RM_PREFIX}Q`, slug: "fstk-rm-q", name: "FSTK RM Q" } });
        const std = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}std-q`, name: "FSTK STD Q", type: ["RAW_MATERIAL"] } });
        const qc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc-q`, name: "FSTK QC Q", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const otherQc = await prisma.warehouse.create({ data: { slug: `${WH_PREFIX}qc-q2`, name: "FSTK QC Q2", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } });
        const october = period("2026-10-01");
        await prisma.rMStock.createMany({
            data: [
                { rm_id: rm.id, location_id: qc.id, stock_condition: "HOLD", period_month: october, qty: 60 },
                { rm_id: rm.id, location_id: qc.id, stock_condition: "GOOD", period_month: october, qty: 30.25 },
                { rm_id: rm.id, location_id: qc.id, stock_condition: "REJECT", period_month: october, qty: 10 },
                { rm_id: rm.id, location_id: std.id, stock_condition: "HOLD", period_month: october, qty: 7 },
                // The HOLD leaves in December, and the GOOD of October has no newer row.
                { rm_id: rm.id, location_id: qc.id, stock_condition: "HOLD", period_month: period("2026-12-01"), qty: 0 },
                { rm_id: rm.id, location_id: otherQc.id, stock_condition: "GOOD", period_month: period("2026-12-01"), qty: 4 },
            ],
        });
        expect((await loadQcRmStock(prisma, [rm.id], 10, 2026)).get(rm.id)).toBe(90.25);
        expect((await loadQcRmStock(prisma, [rm.id], 11, 2026)).get(rm.id)).toBe(90.25);
        expect((await loadQcRmStock(prisma, [rm.id], 12, 2026)).get(rm.id)).toBe(34.25);
        expect((await loadQcRmStock(prisma, [rm.id], 1, 2027)).get(rm.id)).toBe(34.25);
        expect((await loadQcRmStock(prisma, [rm.id], 9, 2026)).get(rm.id)).toBeUndefined();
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
