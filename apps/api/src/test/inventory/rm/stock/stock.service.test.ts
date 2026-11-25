import { describe, test, expect, beforeEach, afterEach, setSystemTime } from "bun:test";
import {
    QueryRMStockSchema,
    QueryRMStockSummarySchema,
    ResponseRMStockSchema,
} from "@erp/shared/inventory/rm/stock/stock.schema";
import { addPeriodMonths, currentPeriodMonth as businessMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import * as stockService from "../../../../modules/application/inventory/rm/stock/stock.service.js";
import * as warehouseService from "../../../../modules/application/warehouse/warehouse.service.js";

const ACTOR = "rm-stock.test@test.local";
const ACTOR_USER = { id: "rm-stock-actor", email: ACTOR };
const periodMonth = new Date(`${businessMonth()}-01T00:00:00.000Z`);

function rmc(name: string) {
    const slug = name.toLowerCase().replace(/\s+/g, "-");
    return { connectOrCreate: { where: { slug }, create: { slug, name } } };
}

function uom(name: string) {
    const slug = name.toLowerCase();
    return { connectOrCreate: { where: { slug }, create: { slug, name } } };
}

async function seedWarehouse() {
    return prisma.warehouse.upsert({
        where: { slug: "stk-test-wh-rm" },
        update: {},
        create: { slug: "stk-test-wh-rm", name: "Stk Test WH RM", type: ["RAW_MATERIAL"], updated_by: ACTOR },
    });
}

beforeEach(async () => {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.rMStock.deleteMany();
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "STK-TEST-" } } });
});

afterEach(async () => {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.rMStock.deleteMany();
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "STK-TEST-" } } });
});

describe("stockService.list", () => {
    test("returns empty list when no RM exist", async () => {
        const result = await stockService.list(QueryRMStockSchema.parse({ page: 1, take: 25 }));
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
    });

    test("returns stock with pivot locations when RM have stock", async () => {
        const rm = await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-RM-001", slug: "stk-test-rm-001", name: "Stock Test RM",
                raw_mat_category: rmc("STK-RMCAT-001"),
                unit: uom("KG"),
            },
        });
        const wh = await seedWarehouse();

        await prisma.rMStock.create({
            data: { rm_id: rm.id, location_id: wh.id, period_month: periodMonth, qty: 50, qty_before: 0, updated_by: ACTOR },
        });
        await prisma.stockMovement.create({
            data: {
                entity_type: "RM", entity_id: rm.id, location_id: wh.id,
                period_month: periodMonth,
                type: "IN", qty: 50, qty_before: 0, qty_after: 50,
                reason: "Opening", created_by: ACTOR,
            },
        });

        const result = await stockService.list(QueryRMStockSchema.parse({ page: 1, take: 25 }));
        expect(result.items.length).toBeGreaterThanOrEqual(1);
        const item = result.items.find((i) => i.barcode === "STK-TEST-RM-001");
        expect(item).toBeDefined();
        expect(item!.total).toBe(50);
        expect(item!.locations[0]!.qty).toBe(50);
    });

    test("filters by search on RM barcode", async () => {
        await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-SRCH", slug: "stk-test-srch", name: "Searchable RM",
                raw_mat_category: rmc("STK-RMCAT-SRCH"),
                unit: uom("KG"),
            },
        });

        const result = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-SRCH", page: 1, take: 25 }));
        expect(result.items.some((i) => i.barcode === "STK-TEST-SRCH")).toBe(true);

        const noMatch = await stockService.list(QueryRMStockSchema.parse({ search: "ZZZZNOMATCH", page: 1, take: 25 }));
        expect(noMatch.items).toEqual([]);
    });

    test("filters by location_slug", async () => {
        const rm = await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-LOC", slug: "stk-test-loc", name: "Location Filter RM",
                raw_mat_category: rmc("STK-RMCAT-LOC"),
                unit: uom("KG"),
            },
        });
        const wh = await seedWarehouse();

        await prisma.rMStock.create({
            data: { rm_id: rm.id, location_id: wh.id, period_month: periodMonth, qty: 30, qty_before: 0, updated_by: ACTOR },
        });

        const result = await stockService.list(QueryRMStockSchema.parse({ location_slug: "stk-test-wh-rm", page: 1, take: 25 }));
        expect(result.items.length).toBeGreaterThanOrEqual(1);
        expect(result.items[0]!.barcode).toBe("STK-TEST-LOC");
    });

    test("sorts by name", async () => {
        await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-B", slug: "stk-test-b", name: "BBB RM",
                raw_mat_category: rmc("STK-RMCAT-B"),
                unit: uom("KG"),
            },
        });
        await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-A", slug: "stk-test-a", name: "AAA RM",
                raw_mat_category: rmc("STK-RMCAT-A"),
                unit: uom("KG"),
            },
        });

        const asc = await stockService.list(QueryRMStockSchema.parse({ sortBy: "name", sortOrder: "asc", page: 1, take: 25 }));
        const names = asc.items.filter((i) => i.barcode?.startsWith("STK-TEST-")).map((i) => i.name);
        expect(names).toEqual(["AAA RM", "BBB RM"]);
    });
});

describe("stockService.summary", () => {
    test("returns empty items when no stock exists", async () => {
        await prisma.rMStock.deleteMany();
        const result = await stockService.summary(QueryRMStockSummarySchema.parse({ page: 1, take: 25 }));
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
    });

    test("returns monthly breakdown for SKUs with stock", async () => {
        const rm1 = await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-SUM1", slug: "stk-test-sum1", name: "Summary RM 1",
                raw_mat_category: rmc("STK-RMCAT-S1"),
                unit: uom("KG"),
            },
        });
        const rm2 = await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-SUM2", slug: "stk-test-sum2", name: "Summary RM 2",
                raw_mat_category: rmc("STK-RMCAT-S2"),
                unit: uom("KG"),
            },
        });
        const wh = await seedWarehouse();

        await prisma.rMStock.create({ data: { rm_id: rm1.id, location_id: wh.id, period_month: periodMonth, qty: 10.5, qty_before: 0, updated_by: ACTOR } });
        await prisma.rMStock.create({ data: { rm_id: rm2.id, location_id: wh.id, period_month: periodMonth, qty: 20.5, qty_before: 0, updated_by: ACTOR } });

        const result = await stockService.summary(QueryRMStockSummarySchema.parse({ page: 1, take: 25 }));
        expect(result.total).toBe(2);
        const item1 = result.items.find((i) => i.barcode === "STK-TEST-SUM1");
        expect(item1).toBeDefined();
        expect(item1!.months.length).toBeGreaterThanOrEqual(1);
        expect(item1!.months.find((m) => m.total_qty > 0)!.total_qty > 0).toBe(true);
    });
});

describe("stockService.summary — period range (#140)", () => {
    // Months are computed from the Jakarta business month, never literal (T06).
    const monthAt = (offset: number, from = businessMonth()) => addPeriodMonths(from, offset);
    const monthDate = (period: string) => {
        const [y, m] = period.split("-").map(Number);
        return new Date(Date.UTC(y!, m! - 1, 1));
    };
    const summaryQuery = (extra: Record<string, unknown> = {}) =>
        QueryRMStockSummarySchema.parse({ page: 1, take: 25, search: "STK-TEST-RNG", ...extra });
    let rmId: string;
    let locId: string;

    beforeEach(async () => {
        const rm = await prisma.rawMaterial.create({
            data: {
                barcode: "STK-TEST-RNG", slug: "stk-test-rng", name: "Range RM",
                raw_mat_category: rmc("STK-RMCAT-RNG"),
                unit: uom("KG"),
            },
        });
        rmId = rm.id;
        locId = (await seedWarehouse()).id;
    });

    afterEach(() => { setSystemTime(); });

    test("returns exactly the requested months, ascending, each with the balance of its own month", async () => {
        await prisma.rMStock.create({
            data: { rm_id: rmId, location_id: locId, period_month: monthDate(monthAt(-2)), qty: 8, qty_before: 0, updated_by: ACTOR },
        });

        const result = await stockService.summary(summaryQuery({ period_month: monthAt(-3), period_month_to: monthAt(-1) }));

        const months = result.items[0]!.months;
        expect(months.map((m) => m.period_month)).toEqual([monthAt(-3), monthAt(-2), monthAt(-1)]);
        // A month without its own row reads 0: no balance is carried from an earlier month.
        expect(months.map((m) => m.total_qty)).toEqual([0, 8, 0]);
    });

    test("defaults to 7 months ending in the Asia/Jakarta month", async () => {
        // 00:30 WIB on 1 Nov 2026 is still 31 Oct in UTC.
        setSystemTime(new Date("2026-10-31T17:30:00.000Z"));

        const result = await stockService.summary(summaryQuery());

        expect(result.items[0]!.months.map((m) => m.period_month)).toEqual([
            "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
        ]);
    });

    test("period_month_to alone ends the range there and starts 6 months before", async () => {
        const result = await stockService.summary(summaryQuery({ period_month_to: monthAt(-1) }));

        const months = result.items[0]!.months.map((m) => m.period_month);
        expect(months).toHaveLength(7);
        expect(months[0]).toBe(monthAt(-7));
        expect(months[6]).toBe(monthAt(-1));
    });

    test("rejects from after to with 400", async () => {
        await expect(
            stockService.summary(summaryQuery({ period_month: monthAt(-1), period_month_to: monthAt(-3) })),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("accepts a 12-month range and rejects a 13-month range with 400", async () => {
        const ok = await stockService.summary(summaryQuery({ period_month: monthAt(-11), period_month_to: monthAt(0) }));
        expect(ok.items[0]!.months).toHaveLength(12);

        await expect(
            stockService.summary(summaryQuery({ period_month: monthAt(-12), period_month_to: monthAt(0) })),
        ).rejects.toMatchObject({ statusCode: 400 });
    });
});

describe("stockService.adjust", () => {
    let rmId: string;
    let rmSlug: string;
    let locId: string;
    let whSlug: string;
    const tag = Date.now();

    beforeEach(async () => {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.rMStock.deleteMany();
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "ADJ-RM-" } } });
        const rm = await prisma.rawMaterial.create({
            data: {
                barcode: `ADJ-RM-${tag}`, slug: `adj-rm-${tag}`, name: "Adjust Test RM",
                raw_mat_category: rmc("ADJ-RMCat"),
                unit: uom("KG"),
            },
        });
        rmId = rm.id;
        rmSlug = rm.slug;
        const wh = await prisma.warehouse.upsert({
            where: { slug: "stksvc-wh-adj-rm" },
            update: {},
            create: { slug: "stksvc-wh-adj-rm", name: "STKSVC WH ADJ RM", type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        locId = wh.id;
        whSlug = wh.slug;
    });

    afterEach(async () => {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.rMStock.deleteMany();
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "ADJ-RM-" } } });
    });

    test("creates RMStock + movement on first IN (lazy seed)", async () => {
        const result = await stockService.adjust(
            { rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 10, reason: "Opening", idempotency_key: crypto.randomUUID() },
            ACTOR_USER,
        );

        expect(result.rm_name).toBe("Adjust Test RM");
        expect(result.qty).toBe(10);
        expect(result.qty_before).toBe(0);
        expect(result.movement_id).toBeGreaterThan(0);

        const stock = await prisma.rMStock.findUnique({ where: { rm_stock_period_unique: { rm_id: rmId, location_id: locId, stock_condition: "GOOD", period_month: periodMonth } } });
        expect(stock).not.toBeNull();
        expect(Number(stock!.qty)).toBe(10);
        expect(Number(stock!.qty_before)).toBe(0);
        expect(stock!.updated_by).toBe(ACTOR);

        const mov = await prisma.stockMovement.findUnique({ where: { id: result.movement_id } });
        expect(mov).not.toBeNull();
        expect(mov!.type).toBe("IN");
        expect(Number(mov!.qty)).toBe(10);
        expect(Number(mov!.qty_before)).toBe(0);
        expect(Number(mov!.qty_after)).toBe(10);
    });

    test("stores updated_at in UTC from the raw SQL ledger writer on any session time zone (#147)", async () => {
        const [setting] = await prisma.$queryRaw<{ zone: string }[]>`SELECT current_setting('TimeZone') AS zone`;
        const zone = setting?.zone;
        const key = { rm_stock_period_unique: { rm_id: rmId, location_id: locId, stock_condition: "GOOD" as const, period_month: periodMonth } };
        // First call inserts the balance row, the second updates it: both raw SQL paths of writeBalances.
        for (const qty of [10, 5]) {
            await stockService.adjust(
                { rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty, reason: "UTC check", idempotency_key: crypto.randomUUID() },
                ACTOR_USER,
            );
            const stock = await prisma.rMStock.findUniqueOrThrow({ where: key });
            const driftMs = Math.abs(stock.updated_at.getTime() - Date.now());
            expect({ zone, driftUnderOneMinute: driftMs < 60_000 }).toEqual({ zone, driftUnderOneMinute: true });
        }
    });

    test("first adjust in a new month carries forward the latest earlier month as qty_before", async () => {
        const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
        await prisma.rMStock.create({
            data: { rm_id: rmId, location_id: locId, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
        });

        const result = await stockService.adjust(
            { rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 3, reason: "Carry", idempotency_key: crypto.randomUUID() },
            ACTOR_USER,
        );

        expect(result.qty_before).toBe(12);
        expect(result.qty).toBe(15);
        const stock = await prisma.rMStock.findFirstOrThrow({ where: { rm_id: rmId, location_id: locId, period_month: periodMonth } });
        expect(Number(stock.qty)).toBe(15);
        expect(Number(stock.qty_before)).toBe(12);
        const mov = await prisma.stockMovement.findUniqueOrThrow({ where: { id: result.movement_id } });
        expect(Number(mov.qty_before)).toBe(12);
        expect(Number(mov.qty_after)).toBe(15);
    });

    describe("Asia/Jakarta business month (#140)", () => {
        afterEach(() => { setSystemTime(); });

        // 00:30 WIB on the 1st of the next month is still the last day of this month in UTC.
        const freezeAtJakartaMonthStart = (): string => {
            const next = addPeriodMonths(businessMonth(), 1);
            setSystemTime(new Date(`${next}-01T00:30:00+07:00`));
            return next;
        };
        const adjustAt = (period?: string) =>
            stockService.adjust(
                { rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 1, reason: "Jakarta", period_month: period, idempotency_key: crypto.randomUUID() },
                ACTOR_USER,
            );

        test("stores the default period in the Jakarta month when UTC is still the previous month", async () => {
            const jakartaMonth = freezeAtJakartaMonthStart();

            const result = await adjustAt();

            expect(result.period_month).toBe(jakartaMonth);
            const stock = await prisma.rMStock.findFirstOrThrow({ where: { rm_id: rmId, location_id: locId } });
            expect(stock.period_month).toEqual(new Date(`${jakartaMonth}-01T00:00:00.000Z`));
        });

        test("keeps the 6-month window from the Jakarta month: -6 passes, -7 and +1 fail", async () => {
            const jakartaMonth = freezeAtJakartaMonthStart();

            await expect(adjustAt(addPeriodMonths(jakartaMonth, -6))).resolves.toMatchObject({ replayed: false });
            await expect(adjustAt(addPeriodMonths(jakartaMonth, -7))).rejects.toMatchObject({ statusCode: 400 });
            await expect(adjustAt(addPeriodMonths(jakartaMonth, 1))).rejects.toMatchObject({ statusCode: 400 });
        });
    });

    test("updates RMStock on subsequent IN", async () => {
        await stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 10, reason: "First", idempotency_key: crypto.randomUUID() }, ACTOR_USER);
        const result = await stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 5.5, reason: "Second", idempotency_key: crypto.randomUUID() }, ACTOR_USER);

        expect(result.qty).toBe(15.5);
        expect(result.qty_before).toBe(10);
    });

    // Spec: a balance cannot become negative. S01 enforces it with rm_stocks_qty_nonnegative_check;
    // S05 replaces the database error with the STOCK_INSUFFICIENT guard.
    test("rejects an OUT that makes RMStock negative and keeps the balance", async () => {
        await stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 5, reason: "First", idempotency_key: crypto.randomUUID() }, ACTOR_USER);
        await expect(
            stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "OUT", qty: 10, reason: "Oversell", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        const stock = await prisma.rMStock.findFirstOrThrow({ where: { rm_id: rmId, location_id: locId, period_month: periodMonth } });
        expect(Number(stock.qty)).toBe(5);
        expect(await prisma.stockMovement.count({ where: { entity_id: rmId, created_by: ACTOR } })).toBe(1);
    });

    test("throws 404 for invalid location_slug", async () => {
        await expect(
            stockService.adjust({ rm_slug: rmSlug, location_slug: "nonexistent-xyz", mode: "IN", qty: 1, reason: "Test", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("throws 400 for soft-deleted RM", async () => {
        await prisma.rawMaterial.update({ where: { id: rmId }, data: { deleted_at: new Date() } });
        await expect(
            stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 1, reason: "Test", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("race condition: 2 parallel IN adjusts don't lose an update", async () => {
        await stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 10, reason: "Seed", idempotency_key: crypto.randomUUID() }, ACTOR_USER);

        await Promise.all([
            stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 5.5, reason: "Concurrent A", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
            stockService.adjust({ rm_slug: rmSlug, location_slug: whSlug, mode: "IN", qty: 5.5, reason: "Concurrent B", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ]);

        const stock = await prisma.rMStock.findUnique({ where: { rm_stock_period_unique: { rm_id: rmId, location_id: locId, stock_condition: "GOOD", period_month: periodMonth } } });
        expect(Number(stock!.qty)).toBe(21);
    });
});

describe("stockService readers — condition balances (S04, ST-03/ST-09)", () => {
    const COND_ACTOR = "rm-stock-cond.test@test.local";
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    const ids = { rm: "", std: "", other: "", qc: "" };

    async function cleanupConditions() {
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: "STK-TEST-COND" } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "STK-TEST-COND" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-cond-" } } });
    }

    beforeEach(async () => {
        await cleanupConditions();
        ids.rm = (await prisma.rawMaterial.create({ data: { barcode: "STK-TEST-COND-RM", slug: "stk-test-cond-rm", name: "Cond RM" } })).id;
        ids.std = (await prisma.warehouse.create({ data: { slug: "stk-cond-std", name: "Cond STD", type: ["RAW_MATERIAL"], updated_by: COND_ACTOR } })).id;
        ids.other = (await prisma.warehouse.create({ data: { slug: "stk-cond-std-2", name: "Cond STD 2", type: ["RAW_MATERIAL"], updated_by: COND_ACTOR } })).id;
        ids.qc = (await prisma.warehouse.create({ data: { slug: "stk-cond-qc", name: "Cond QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: COND_ACTOR } })).id;
        // The readers use the exact period month. The previous-month row must not reach the current month.
        await prisma.rMStock.createMany({ data: [
            { rm_id: ids.rm, location_id: ids.std, stock_condition: "GOOD", period_month: periodMonth, qty: 50 },
            { rm_id: ids.rm, location_id: ids.std, stock_condition: "HOLD", period_month: periodMonth, qty: 10 },
            { rm_id: ids.rm, location_id: ids.std, stock_condition: "REJECT", period_month: periodMonth, qty: 5 },
            { rm_id: ids.rm, location_id: ids.other, stock_condition: "REJECT", period_month: periodMonth, qty: 2.5 },
            { rm_id: ids.rm, location_id: ids.qc, stock_condition: "GOOD", period_month: periodMonth, qty: 20 },
            { rm_id: ids.rm, location_id: ids.other, stock_condition: "GOOD", period_month: previousMonth, qty: 999 },
        ] });
    });
    afterEach(cleanupConditions);

    test("list separates physical and available per location and per item", async () => {
        const result = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-COND" }));
        const item = result.items.find((row) => row.slug === "stk-test-cond-rm")!;
        expect(item).toMatchObject({ total: 87.5, good_qty: 70, hold_qty: 10, reject_qty: 7.5, physical_qty: 87.5, available_qty: 50 });
        const byCode = new Map(item.locations.map((location) => [location.location_code, location]));
        expect(byCode.get("stk-cond-std")).toMatchObject({ qty: 65, good_qty: 50, hold_qty: 10, reject_qty: 5, physical_qty: 65, available_qty: 50 });
        expect(byCode.get("stk-cond-std-2")).toMatchObject({ qty: 2.5, good_qty: 0, hold_qty: 0, reject_qty: 2.5, physical_qty: 2.5, available_qty: 0 });
        expect(byCode.get("stk-cond-qc")).toMatchObject({ qty: 20, good_qty: 20, hold_qty: 0, reject_qty: 0, physical_qty: 20, available_qty: 0 });
    });

    test("condition filter selects items with that balance and keeps the physical total", async () => {
        const withHold = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-COND", stock_condition: "HOLD" }));
        expect(withHold.items.map((row) => row.slug)).toEqual(["stk-test-cond-rm"]);
        expect(withHold.items[0]).toMatchObject({ total: 87.5, physical_qty: 87.5, hold_qty: 10 });

        await prisma.rMStock.updateMany({ where: { rm_id: ids.rm, stock_condition: "HOLD" }, data: { qty: 0 } });
        const noHold = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-COND", stock_condition: "HOLD" }));
        expect(noHold.items).toEqual([]);
        expect(noHold.total).toBe(0);

        const rejectAtOther = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-COND", stock_condition: "GOOD", location_slug: "stk-cond-std-2" }));
        expect(rejectAtOther.items).toEqual([]);
    });

    test("summary reads every condition from the rows of each exact month", async () => {
        const result = await stockService.summary(QueryRMStockSummarySchema.parse({ search: "STK-TEST-COND" }));
        const months = result.items.find((row) => row.slug === "stk-test-cond-rm")!.months;
        const current = months.at(-1)!;
        expect(current).toMatchObject({ total_qty: 87.5, good_qty: 70, hold_qty: 10, reject_qty: 7.5, physical_qty: 87.5, available_qty: 50 });
        expect(months.at(-2)).toMatchObject({ total_qty: 999, available_qty: 999 });
        expect(months.at(0)).toMatchObject({ total_qty: 0, good_qty: 0, hold_qty: 0, reject_qty: 0, physical_qty: 0, available_qty: 0 });
    });
});

describe("stockService.adjust — conditions and idempotency (S05, ST-05/ST-10)", () => {
    const IDEM_ACTOR = { id: "rm-idem-actor", email: ACTOR };
    const OTHER_ACTOR = { id: "rm-idem-other", email: ACTOR };
    const ids = { rm: "", wh: "", qc: "" };
    const rmSlug = "stk-test-idem-rm";
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    const payload = (overrides: Partial<Parameters<typeof stockService.adjust>[0]> = {}) => ({
        rm_slug: rmSlug, location_slug: "stk-idem-wh", mode: "IN" as const, qty: 5, reason: "Idem", idempotency_key: crypto.randomUUID(), ...overrides,
    });
    const stockOf = async (condition: "GOOD" | "HOLD" | "REJECT", period = periodMonth) =>
        Number((await prisma.rMStock.findUnique({ where: { rm_stock_period_unique: { rm_id: ids.rm, location_id: ids.wh, stock_condition: condition, period_month: period } } }))?.qty ?? NaN);

    async function cleanupIdem() {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: "STK-TEST-IDEM" } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "STK-TEST-IDEM" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-idem-" } } });
    }

    beforeEach(async () => {
        await cleanupIdem();
        ids.rm = (await prisma.rawMaterial.create({ data: { barcode: "STK-TEST-IDEM-RM", slug: rmSlug, name: "Idem RM" } })).id;
        ids.wh = (await prisma.warehouse.create({ data: { slug: "stk-idem-wh", name: "Idem WH", type: ["RAW_MATERIAL"] } })).id;
        ids.qc = (await prisma.warehouse.create({ data: { slug: "stk-idem-qc", name: "Idem QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING" } })).id;
    });
    afterEach(cleanupIdem);

    test("adjust changes GOOD only and keeps HOLD and REJECT", async () => {
        await prisma.rMStock.createMany({ data: [
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 20 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "HOLD", period_month: periodMonth, qty: 10 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "REJECT", period_month: periodMonth, qty: 5 },
        ] });
        const result = await stockService.adjust(payload({ mode: "OUT", qty: 15 }), IDEM_ACTOR);
        expect(result).toMatchObject({ qty_before: 20, qty: 5, replayed: false });
        expect(await stockOf("GOOD")).toBe(5);
        expect(await stockOf("HOLD")).toBe(10);
        expect(await stockOf("REJECT")).toBe(5);
        const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: result.movement_id } });
        expect(movement.stock_condition).toBe("GOOD");
        await expect(stockService.adjust(payload({ mode: "OUT", qty: 6 }), IDEM_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
    });

    test("rejects a QC_INCOMING warehouse", async () => {
        await expect(stockService.adjust(payload({ location_slug: "stk-idem-qc" }), IDEM_ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        expect(await prisma.stockMovement.count({ where: { entity_id: ids.rm } })).toBe(0);
    });

    test("a backdated adjust moves later GOOD rows by the same delta and leaves other conditions", async () => {
        await prisma.rMStock.createMany({ data: [
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: previousMonth, qty: 10 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 4 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "REJECT", period_month: periodMonth, qty: 3 },
        ] });
        const period = `${previousMonth.getUTCFullYear()}-${String(previousMonth.getUTCMonth() + 1).padStart(2, "0")}`;
        await stockService.adjust(payload({ period_month: period, qty: 2 }), IDEM_ACTOR);
        expect(await stockOf("GOOD", previousMonth)).toBe(12);
        expect(await stockOf("GOOD")).toBe(6);
        expect(await stockOf("REJECT")).toBe(3);
        await expect(stockService.adjust(payload({ period_month: period, mode: "OUT", qty: 7 }), IDEM_ACTOR)).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
    });

    test("an identical retry posts once and replays the first result", async () => {
        const request = payload();
        const first = await stockService.adjust(request, IDEM_ACTOR);
        const retry = await stockService.adjust({ ...request }, IDEM_ACTOR);
        expect(first.replayed).toBe(false);
        expect(retry).toEqual({ ...first, replayed: true });
        expect(await stockOf("GOOD")).toBe(5);
        expect(await prisma.stockMovement.count({ where: { entity_id: ids.rm } })).toBe(1);
    });

    test("the same key with a different payload returns 409 IDEMPOTENCY_CONFLICT", async () => {
        const request = payload();
        await stockService.adjust(request, IDEM_ACTOR);
        await expect(stockService.adjust({ ...request, qty: 6 }, IDEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(stockService.adjust({ ...request, mode: "OUT" }, IDEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await stockOf("GOOD")).toBe(5);
    });

    test("a replay is found before the balance check", async () => {
        await prisma.rMStock.create({ data: { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 5 } });
        const request = payload({ mode: "OUT", qty: 5 });
        await stockService.adjust(request, IDEM_ACTOR);
        const retry = await stockService.adjust(request, IDEM_ACTOR);
        expect(retry).toMatchObject({ replayed: true, qty: 0, qty_before: 5 });
    });

    test("concurrent identical requests post once", async () => {
        const request = payload();
        const results = await Promise.all([
            stockService.adjust(request, IDEM_ACTOR),
            stockService.adjust({ ...request }, IDEM_ACTOR),
            stockService.adjust({ ...request }, IDEM_ACTOR),
        ]);
        expect(results.filter((r) => !r.replayed)).toHaveLength(1);
        expect(new Set(results.map((r) => r.movement_id)).size).toBe(1);
        expect(await stockOf("GOOD")).toBe(5);
    });

    test("keys are scoped per actor", async () => {
        const request = payload();
        await stockService.adjust(request, IDEM_ACTOR);
        const other = await stockService.adjust(request, OTHER_ACTOR);
        expect(other.replayed).toBe(false);
        expect(await stockOf("GOOD")).toBe(10);
    });
});

// ─── Deterministic races (code review r1 F2/F3) ─────────────────────────
// A test transaction holds the RM row lock, so concurrent requests pass their early checks and wait.
async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
    `;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

async function holdRawMaterialLock(rmId: string): Promise<{ release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${rmId} FOR UPDATE`;
        taken();
        await released;
    }, { timeout: 20_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

describe("stockService.adjust — races (review r1 F2/F3)", () => {
    const RACE_ACTOR = { id: "rm-race-actor", email: ACTOR };
    const ids = { rm: "", wh: "" };

    async function cleanupRace() {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: "STK-TEST-RACE" } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "STK-TEST-RACE" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-race-" } } });
    }
    beforeEach(async () => {
        await cleanupRace();
        ids.rm = (await prisma.rawMaterial.create({ data: { barcode: "STK-TEST-RACE-RM", slug: "stk-test-race-rm", name: "Race RM" } })).id;
        ids.wh = (await prisma.warehouse.create({ data: { slug: "stk-race-wh", name: "Race WH", type: ["RAW_MATERIAL"] } })).id;
    });
    afterEach(cleanupRace);

    const request = (overrides: Partial<Parameters<typeof stockService.adjust>[0]> = {}) => ({
        rm_slug: "stk-test-race-rm", location_slug: "stk-race-wh", mode: "IN" as const, qty: 5, reason: "Race", idempotency_key: crypto.randomUUID(), ...overrides,
    });

    test("a stock_role change and a concurrent adjust never both commit (F2)", async () => {
        const hold = await holdRawMaterialLock(ids.rm);
        const adjust = stockService.adjust(request(), RACE_ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        let roleSettled = false;
        const roleChange = warehouseService.update("stk-race-wh", { stock_role: "QC_INCOMING" }, ACTOR, { all: true }).finally(() => { roleSettled = true; });
        await waitUntil(async () => roleSettled || (await lockWaiters()) >= 2);
        await hold.release();
        const [adjusted, changed] = await Promise.allSettled([adjust, roleChange]);

        expect([adjusted.status, changed.status]).not.toEqual(["fulfilled", "fulfilled"]);
        expect(adjusted.status).toBe("fulfilled");
        expect(changed.status === "rejected" && changed.reason).toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: ids.wh } })).stock_role).toBe("STANDARD");
    });

    test("two identical OUT requests for the whole balance post once and replay (F3)", async () => {
        await prisma.rMStock.create({ data: { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 5 } });
        const body = request({ mode: "OUT", qty: 5 });
        const hold = await holdRawMaterialLock(ids.rm);
        const first = stockService.adjust(body, RACE_ACTOR);
        const second = stockService.adjust({ ...body }, RACE_ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await hold.release();
        const results = await Promise.all([first, second]);

        expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
        expect(new Set(results.map((r) => r.movement_id)).size).toBe(1);
        expect(await prisma.stockMovement.count({ where: { entity_id: ids.rm } })).toBe(1);
        expect(Number((await prisma.rMStock.findFirstOrThrow({ where: { rm_id: ids.rm, period_month: periodMonth } })).qty)).toBe(0);
    });
});


describe("stockService.list — last balance of a month without a stock count (rm-stock BR8)", () => {
    const LB_ACTOR = "rm-stock-lb.test@test.local";
    const previousPeriod = addPeriodMonths(businessMonth(), -1);
    const previousMonth = new Date(`${previousPeriod}-01T00:00:00.000Z`);
    const twoMonthsBack = new Date(`${addPeriodMonths(businessMonth(), -2)}-01T00:00:00.000Z`);
    const ids = { rm: "", rmCounted: "", wh: "", qc: "" };

    async function cleanup() {
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: "STK-TEST-LB" } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "STK-TEST-LB" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-lb-rm-" } } });
    }

    beforeEach(async () => {
        await cleanup();
        ids.rm = (await prisma.rawMaterial.create({ data: { barcode: "STK-TEST-LB-A", slug: "stk-test-lb-a", name: "LB RM A" } })).id;
        ids.rmCounted = (await prisma.rawMaterial.create({ data: { barcode: "STK-TEST-LB-B", slug: "stk-test-lb-b", name: "LB RM B" } })).id;
        ids.wh = (await prisma.warehouse.create({ data: { slug: "stk-lb-rm-wh", name: "LB RM WH", type: ["RAW_MATERIAL"], updated_by: LB_ACTOR } })).id;
        ids.qc = (await prisma.warehouse.create({ data: { slug: "stk-lb-rm-qc", name: "LB RM QC", type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: LB_ACTOR } })).id;
        await prisma.rMStock.createMany({ data: [
            // A: no row this month. Physical = GOOD 2899.5 + HOLD 3 (previous month) + QC GOOD 20 (two months back).
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: twoMonthsBack, qty: 3100 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "GOOD", period_month: previousMonth, qty: 2899.5 },
            { rm_id: ids.rm, location_id: ids.wh, stock_condition: "HOLD", period_month: previousMonth, qty: 3 },
            { rm_id: ids.rm, location_id: ids.qc, stock_condition: "GOOD", period_month: twoMonthsBack, qty: 20 },
            // B: counted this month.
            { rm_id: ids.rmCounted, location_id: ids.wh, stock_condition: "GOOD", period_month: previousMonth, qty: 30 },
            { rm_id: ids.rmCounted, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 12 },
        ] });
    });
    afterEach(cleanup);

    test("a month without a row reads 0 and carries the latest earlier physical total with its month", async () => {
        const result = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-LB" }));
        const bySlug = new Map(result.items.map((row) => [row.slug, row]));
        expect(bySlug.get("stk-test-lb-a")).toMatchObject({ total: 0, physical_qty: 0, locations: [] });
        expect(bySlug.get("stk-test-lb-a")!.last_balance).toEqual({ period_month: previousPeriod, physical_qty: 2922.5 });
        expect(bySlug.get("stk-test-lb-b")).toMatchObject({ total: 12 });
        expect(bySlug.get("stk-test-lb-b")!.last_balance ?? null).toBeNull();
        expect(result.items.every((row) => ResponseRMStockSchema.safeParse(row).success)).toBe(true);
    });
});

describe("stockService.list — decimal sums (rm-stock BR8, ADR 0016 Decision 6)", () => {
    const DEC_ACTOR = "rm-stock-dec.test@test.local";

    async function cleanupDecimal() {
        await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: "STK-TEST-DEC" } } } });
        await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "STK-TEST-DEC" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-dec-" } } });
    }

    const makeWarehouse = (slug: string) =>
        prisma.warehouse.create({ data: { slug, name: `Dec ${slug}`, type: ["RAW_MATERIAL"], updated_by: DEC_ACTOR } });

    beforeEach(async () => {
        await cleanupDecimal();
    });
    afterEach(cleanupDecimal);

    test("sums GOOD 0.10 three times in three non-QC locations to exactly 0.3", async () => {
        const rm = await prisma.rawMaterial.create({ data: { barcode: "STK-TEST-DEC-A", slug: "stk-test-dec-a", name: "Dec RM A" } });
        const w1 = await makeWarehouse("stk-dec-1");
        const w2 = await makeWarehouse("stk-dec-2");
        const w3 = await makeWarehouse("stk-dec-3");
        await prisma.rMStock.createMany({ data: [
            { rm_id: rm.id, location_id: w1.id, stock_condition: "GOOD", period_month: periodMonth, qty: 0.1 },
            { rm_id: rm.id, location_id: w2.id, stock_condition: "GOOD", period_month: periodMonth, qty: 0.1 },
            { rm_id: rm.id, location_id: w3.id, stock_condition: "GOOD", period_month: periodMonth, qty: 0.1 },
        ] });

        const result = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-DEC-A" }));
        const item = result.items.find((row) => row.slug === "stk-test-dec-a")!;
        expect(item.good_qty).toBe(0.3);
        expect(item.available_qty).toBe(0.3);
        expect(item.physical_qty).toBe(0.3);
    });

    test("keeps GOOD 1.25, HOLD 0.75, and REJECT 0.5 per condition and sums physical to 2.5", async () => {
        const rm = await prisma.rawMaterial.create({ data: { barcode: "STK-TEST-DEC-B", slug: "stk-test-dec-b", name: "Dec RM B" } });
        const wh = await makeWarehouse("stk-dec-4");
        await prisma.rMStock.createMany({ data: [
            { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth, qty: 1.25 },
            { rm_id: rm.id, location_id: wh.id, stock_condition: "HOLD", period_month: periodMonth, qty: 0.75 },
            { rm_id: rm.id, location_id: wh.id, stock_condition: "REJECT", period_month: periodMonth, qty: 0.5 },
        ] });

        const result = await stockService.list(QueryRMStockSchema.parse({ search: "STK-TEST-DEC-B" }));
        const item = result.items.find((row) => row.slug === "stk-test-dec-b")!;
        expect(item.good_qty).toBe(1.25);
        expect(item.hold_qty).toBe(0.75);
        expect(item.reject_qty).toBe(0.5);
        expect(item.physical_qty).toBe(2.5);
        expect(item.available_qty).toBe(1.25);
    });
});
