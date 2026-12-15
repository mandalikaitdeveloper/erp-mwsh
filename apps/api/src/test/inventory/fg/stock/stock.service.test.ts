import { describe, test, expect, beforeEach, afterEach, setSystemTime } from "bun:test";
import {
    QueryFGStockSchema,
    QueryFGStockSummarySchema,
    ResponseFGStockSchema,
} from "@erp/shared/inventory/fg/stock/stock.schema";
import { addPeriodMonths, currentPeriodMonth as businessMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";
import * as stockService from "../../../../modules/application/inventory/fg/stock/stock.service.js";
import * as warehouseService from "../../../../modules/application/warehouse/warehouse.service.js";
import { demoteQcWarehouse } from "../../../fixtures/qc-warehouse.js";

const ACTOR = "stock.test@test.local";
const ACTOR_USER = { id: "fg-stock-actor", email: ACTOR };
const periodMonth = new Date(`${businessMonth()}-01T00:00:00.000Z`);

function cat(name: string) {
    const slug = name.toLowerCase().replace(/\s+/g, "-");
    return { connectOrCreate: { where: { slug }, create: { slug, name } } };
}

function sz(size: number) {
    return { connectOrCreate: { where: { size }, create: { size } } };
}

function uom(name: string) {
    const slug = name.toLowerCase();
    return { connectOrCreate: { where: { slug }, create: { slug, name } } };
}

async function seedWarehouse() {
    return prisma.warehouse.upsert({
        where: { slug: "stk-test-wh-fg" },
        update: {},
        create: { slug: "stk-test-wh-fg", name: "Stk Test WH FG", type: ["FINISH_GOODS"], updated_by: ACTOR },
    });
}

beforeEach(async () => {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.fGStock.deleteMany();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "STK-TEST-" } } });
});

afterEach(async () => {
    await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
    await prisma.fGStock.deleteMany();
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "STK-TEST-" } } });
});

describe("stockService.list", () => {
    test("returns empty list when no FG exist", async () => {
        const result = await stockService.list(QueryFGStockSchema.parse({ page: 1, take: 25 }));
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
    });

    test("returns stock with pivot locations when FG have stock", async () => {
        const fg = await prisma.finishGood.create({
            data: {
                code: "STK-TEST-FG-001", slug: "stk-test-fg-001", name: "Stock Test FG",
                category: cat("STK-CAT-001"),
                size: sz(88801),
                unit: uom("PCS"),
            },
        });
        const wh = await seedWarehouse();

        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: wh.id, period_month: periodMonth, qty: 50, qty_before: 0, updated_by: ACTOR },
        });
        await prisma.stockMovement.create({
            data: {
                entity_type: "FG", entity_id: fg.id, location_id: wh.id,
                period_month: periodMonth,
                type: "IN", qty: 50, qty_before: 0, qty_after: 50,
                reason: "Opening", created_by: ACTOR,
            },
        });

        const result = await stockService.list(QueryFGStockSchema.parse({ page: 1, take: 25 }));
        expect(result.items.length).toBeGreaterThanOrEqual(1);
        const item = result.items.find((i) => i.code === "STK-TEST-FG-001");
        expect(item).toBeDefined();
        expect(item!.total).toBe(50);
        expect(item!.locations[0]!.qty).toBe(50);
    });

    test("filters by search on FG code", async () => {
        await prisma.finishGood.create({
            data: {
                code: "STK-TEST-SRCH", slug: "stk-test-srch", name: "Searchable FG",
                category: cat("STK-CAT-SRCH"),
                size: sz(88802),
                unit: uom("PCS"),
            },
        });

        const result = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-SRCH", page: 1, take: 25 }));
        expect(result.items.some((i) => i.code === "STK-TEST-SRCH")).toBe(true);

        const noMatch = await stockService.list(QueryFGStockSchema.parse({ search: "ZZZZNOMATCH", page: 1, take: 25 }));
        expect(noMatch.items).toEqual([]);
    });

    test("filters by location_slug", async () => {
        const fg = await prisma.finishGood.create({
            data: {
                code: "STK-TEST-LOC", slug: "stk-test-loc", name: "Location Filter FG",
                category: cat("STK-CAT-LOC"),
                size: sz(88801),
                unit: uom("PCS"),
            },
        });
        const wh = await seedWarehouse();

        await prisma.fGStock.create({
            data: { fg_id: fg.id, location_id: wh.id, period_month: periodMonth, qty: 30, qty_before: 0, updated_by: ACTOR },
        });

        const result = await stockService.list(QueryFGStockSchema.parse({ location_slug: "stk-test-wh-fg", page: 1, take: 25 }));
        expect(result.items.length).toBeGreaterThanOrEqual(1);
        expect(result.items[0]!.code).toBe("STK-TEST-LOC");
    });

    test("sorts by name", async () => {
        await prisma.finishGood.create({
            data: {
                code: "STK-TEST-B", slug: "stk-test-b", name: "BBB FG",
                category: cat("STK-CAT-B"),
                size: sz(88801),
                unit: uom("PCS"),
            },
        });
        await prisma.finishGood.create({
            data: {
                code: "STK-TEST-A", slug: "stk-test-a", name: "AAA FG",
                category: cat("STK-CAT-A"),
                size: sz(88802),
                unit: uom("PCS"),
            },
        });

        const asc = await stockService.list(QueryFGStockSchema.parse({ sortBy: "name", sortOrder: "asc", page: 1, take: 25 }));
        const names = asc.items.filter((i) => i.code.startsWith("STK-TEST-")).map((i) => i.name);
        expect(names).toEqual(["AAA FG", "BBB FG"]);
    });
});

describe("stockService.summary", () => {
    test("returns empty items when no stock exists", async () => {
        await prisma.fGStock.deleteMany();
        const result = await stockService.summary(QueryFGStockSummarySchema.parse({ page: 1, take: 25 }));
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
    });

    test("returns monthly breakdown for SKUs with stock", async () => {
        const fg1 = await prisma.finishGood.create({
            data: {
                code: "STK-TEST-SUM1", slug: "stk-test-sum1", name: "Summary FG 1",
                category: cat("STK-CAT-S1"),
                size: sz(88801),
                unit: uom("PCS"),
            },
        });
        const fg2 = await prisma.finishGood.create({
            data: {
                code: "STK-TEST-SUM2", slug: "stk-test-sum2", name: "Summary FG 2",
                category: cat("STK-CAT-S2"),
                size: sz(88802),
                unit: uom("PCS"),
            },
        });
        const wh = await seedWarehouse();

        await prisma.fGStock.create({ data: { fg_id: fg1.id, location_id: wh.id, period_month: periodMonth, qty: 10, qty_before: 0, updated_by: ACTOR } });
        await prisma.fGStock.create({ data: { fg_id: fg2.id, location_id: wh.id, period_month: periodMonth, qty: 20, qty_before: 0, updated_by: ACTOR } });

        const result = await stockService.summary(QueryFGStockSummarySchema.parse({ page: 1, take: 25 }));
        expect(result.total).toBe(2);
        const item1 = result.items.find((i) => i.code === "STK-TEST-SUM1");
        expect(item1).toBeDefined();
        expect(item1!.months.length).toBeGreaterThanOrEqual(1);
        expect(item1!.months.find((m) => m.total_qty > 0)!.total_qty).toBe(10);
    });
});

describe("stockService.summary — period range (#140)", () => {
    // Months are computed from the Jakarta business month, never literal (T06).
    const monthAt = (offset: number) => addPeriodMonths(businessMonth(), offset);
    const monthDate = (period: string) => {
        const [y, m] = period.split("-").map(Number);
        return new Date(Date.UTC(y!, m! - 1, 1));
    };
    const summaryQuery = (extra: Record<string, unknown> = {}) =>
        QueryFGStockSummarySchema.parse({ page: 1, take: 25, search: "STK-TEST-RNG", ...extra });
    let fgId: string;
    let locId: string;

    beforeEach(async () => {
        const fg = await prisma.finishGood.create({
            data: {
                code: "STK-TEST-RNG", slug: "stk-test-rng", name: "Range FG",
                category: cat("STK-CAT-RNG"),
                size: sz(88801),
                unit: uom("PCS"),
            },
        });
        fgId = fg.id;
        locId = (await seedWarehouse()).id;
    });

    afterEach(() => { setSystemTime(); });

    test("returns exactly the requested months, ascending, each with the balance of its own month", async () => {
        await prisma.fGStock.create({
            data: { fg_id: fgId, location_id: locId, period_month: monthDate(monthAt(-2)), qty: 8, qty_before: 0, updated_by: ACTOR },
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
    let fgId: string;
    let fgSlug: string;
    let locId: string;
    let whSlug: string;
    const tag = Date.now();

    beforeEach(async () => {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.fGStock.deleteMany();
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: "ADJ-FG-" } } });
        const fg = await prisma.finishGood.create({
            data: {
                code: `ADJ-FG-${tag}`, slug: `adj-fg-${tag}`, name: "Adjust Test FG",
                category: cat("ADJ-Cat"),
                size: sz(77601),
                unit: uom("PCS"),
            },
        });
        fgId = fg.id;
        fgSlug = fg.slug;
        const wh = await prisma.warehouse.upsert({
            where: { slug: "stksvc-wh-adj" },
            update: {},
            create: { slug: "stksvc-wh-adj", name: "STKSVC WH ADJ", type: ["FINISH_GOODS"], updated_by: ACTOR },
        });
        locId = wh.id;
        whSlug = wh.slug;
    });

    afterEach(async () => {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.fGStock.deleteMany();
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: "ADJ-FG-" } } });
    });

    test("creates FGStock + movement on first IN (lazy seed)", async () => {
        const result = await stockService.adjust(
            { fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 10, reason: "Opening", idempotency_key: crypto.randomUUID() },
            ACTOR_USER,
        );

        expect(result.fg_code).toBe("ADJ-FG-" + tag);
        expect(result.qty).toBe(10);
        expect(result.qty_before).toBe(0);
        expect(result.movement_id).toBeGreaterThan(0);

        const stock = await prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id: fgId, location_id: locId, stock_condition: "GOOD", period_month: periodMonth } } });
        expect(stock).not.toBeNull();
        expect(stock!.qty).toBe(10);
        expect(stock!.qty_before).toBe(0);
        expect(stock!.updated_by).toBe(ACTOR);

        const mov = await prisma.stockMovement.findUnique({ where: { id: result.movement_id } });
        expect(mov).not.toBeNull();
        expect(mov!.type).toBe("IN");
        expect(Number(mov!.qty)).toBe(10);
        expect(Number(mov!.qty_before)).toBe(0);
        expect(Number(mov!.qty_after)).toBe(10);
    });

    test("first adjust in a new month carries forward the latest earlier month as qty_before", async () => {
        const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
        await prisma.fGStock.create({
            data: { fg_id: fgId, location_id: locId, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
        });

        const result = await stockService.adjust(
            { fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 3, reason: "Carry", idempotency_key: crypto.randomUUID() },
            ACTOR_USER,
        );

        expect(result.qty_before).toBe(12);
        expect(result.qty).toBe(15);
        const stock = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: fgId, location_id: locId, period_month: periodMonth } });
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
                { fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 1, reason: "Jakarta", period_month: period, idempotency_key: crypto.randomUUID() },
                ACTOR_USER,
            );

        test("stores the default period in the Jakarta month when UTC is still the previous month", async () => {
            const jakartaMonth = freezeAtJakartaMonthStart();

            const result = await adjustAt();

            expect(result.period_month).toBe(jakartaMonth);
            const stock = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: fgId, location_id: locId } });
            expect(stock.period_month).toEqual(new Date(`${jakartaMonth}-01T00:00:00.000Z`));
        });

        test("keeps the 6-month window from the Jakarta month: -6 passes, -7 and +1 fail", async () => {
            const jakartaMonth = freezeAtJakartaMonthStart();

            await expect(adjustAt(addPeriodMonths(jakartaMonth, -6))).resolves.toMatchObject({ replayed: false });
            await expect(adjustAt(addPeriodMonths(jakartaMonth, -7))).rejects.toMatchObject({ statusCode: 400 });
            await expect(adjustAt(addPeriodMonths(jakartaMonth, 1))).rejects.toMatchObject({ statusCode: 400 });
        });
    });

    test("updates FGStock on subsequent IN", async () => {
        await stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 10, reason: "First", idempotency_key: crypto.randomUUID() }, ACTOR_USER);
        const result = await stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 5, reason: "Second", idempotency_key: crypto.randomUUID() }, ACTOR_USER);

        expect(result.qty).toBe(15);
        expect(result.qty_before).toBe(10);
    });

    // Spec: a balance cannot become negative. S01 enforces it with fg_stocks_qty_nonnegative_check;
    // S05 replaces the database error with the STOCK_INSUFFICIENT guard.
    test("rejects an OUT that makes FGStock negative and keeps the balance", async () => {
        await stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 5, reason: "First", idempotency_key: crypto.randomUUID() }, ACTOR_USER);
        await expect(
            stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "OUT", qty: 10, reason: "Oversell", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        const stock = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: fgId, location_id: locId, period_month: periodMonth } });
        expect(Number(stock.qty)).toBe(5);
        expect(await prisma.stockMovement.count({ where: { entity_id: fgId, created_by: ACTOR } })).toBe(1);
    });

    test("throws 404 for invalid location_slug", async () => {
        await expect(
            stockService.adjust({ fg_slug: fgSlug, location_slug: "nonexistent-xyz", mode: "IN", qty: 1, reason: "Test", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("throws 400 for soft-deleted FG", async () => {
        await prisma.finishGood.update({ where: { id: fgId }, data: { deleted_at: new Date() } });
        await expect(
            stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 1, reason: "Test", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("race condition: 2 parallel IN adjusts don't lose an update", async () => {
        await stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 10, reason: "Seed", idempotency_key: crypto.randomUUID() }, ACTOR_USER);

        await Promise.all([
            stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 5, reason: "Concurrent A", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
            stockService.adjust({ fg_slug: fgSlug, location_slug: whSlug, mode: "IN", qty: 5, reason: "Concurrent B", idempotency_key: crypto.randomUUID() }, ACTOR_USER),
        ]);

        const stock = await prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id: fgId, location_id: locId, stock_condition: "GOOD", period_month: periodMonth } } });
        expect(stock!.qty).toBe(20);
    });
});

describe("stockService readers — condition balances (S04, ST-03/ST-09)", () => {
    const COND_ACTOR = "fg-stock-cond.test@test.local";
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    const ids = { fg: "", wh: "", wh2: "", outlet: "", outlet2: "" };

    async function cleanupConditions() {
        await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "STK-TEST-COND" } } } });
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: "STK-TEST-COND" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-cond-fg-" } } });
        await prisma.outlet.deleteMany({ where: { code: { startsWith: "STK-COND-" } } });
    }

    beforeEach(async () => {
        await cleanupConditions();
        ids.fg = (await prisma.finishGood.create({ data: { code: "STK-TEST-COND-FG", slug: "stk-test-cond-fg", name: "Cond FG" } })).id;
        ids.wh = (await prisma.warehouse.create({ data: { slug: "stk-cond-fg-wh", name: "Cond FG WH", type: ["FINISH_GOODS"], updated_by: COND_ACTOR } })).id;
        ids.wh2 = (await prisma.warehouse.create({ data: { slug: "stk-cond-fg-wh2", name: "Cond FG WH2", type: ["FINISH_GOODS"], updated_by: COND_ACTOR } })).id;
        ids.outlet = (await prisma.outlet.create({ data: { code: "STK-COND-O1", slug: "stk-cond-o1", name: "Cond Outlet 1" } })).id;
        ids.outlet2 = (await prisma.outlet.create({ data: { code: "STK-COND-O2", slug: "stk-cond-o2", name: "Cond Outlet 2" } })).id;
        // The readers use the exact period month (rm-stock BR10). The previous-month row must not reach the current month.
        await prisma.fGStock.createMany({ data: [
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 47 },
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "REJECT", period_month: periodMonth, qty: 3 },
            { fg_id: ids.fg, location_id: ids.wh2, stock_condition: "REJECT", period_month: periodMonth, qty: 4 },
            { fg_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", period_month: periodMonth, qty: 20 },
            { fg_id: ids.fg, location_id: ids.outlet, stock_condition: "REJECT", period_month: periodMonth, qty: 5 },
            { fg_id: ids.fg, location_id: ids.outlet2, stock_condition: "REJECT", period_month: periodMonth, qty: 1 },
            { fg_id: ids.fg, location_id: ids.wh2, stock_condition: "GOOD", period_month: previousMonth, qty: 999 },
        ] });
    });
    afterEach(cleanupConditions);

    test("list keeps separate reject balances per warehouse and outlet", async () => {
        const result = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-COND" }));
        const item = result.items.find((row) => row.slug === "stk-test-cond-fg")!;
        expect(item).toMatchObject({ total: 80, good_qty: 67, reject_qty: 13, physical_qty: 80, available_qty: 67 });
        const byCode = new Map(item.locations.map((location) => [location.location_code, location]));
        expect(byCode.get("stk-cond-fg-wh")).toMatchObject({ qty: 50, good_qty: 47, reject_qty: 3, physical_qty: 50, available_qty: 47 });
        expect(byCode.get("stk-cond-fg-wh2")).toMatchObject({ qty: 4, good_qty: 0, reject_qty: 4, physical_qty: 4, available_qty: 0 });
        expect(byCode.get("STK-COND-O1")).toMatchObject({ qty: 25, good_qty: 20, reject_qty: 5, physical_qty: 25, available_qty: 20 });
        expect(byCode.get("STK-COND-O2")).toMatchObject({ qty: 1, good_qty: 0, reject_qty: 1, physical_qty: 1, available_qty: 0 });
    });

    test("REJECT filter keeps the physical total", async () => {
        const result = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-COND", stock_condition: "REJECT", location_slug: "STK-COND-O2" }));
        expect(result.items.map((row) => row.slug)).toEqual(["stk-test-cond-fg"]);
        expect(result.items[0]).toMatchObject({ total: 1, reject_qty: 1, good_qty: 0 });
        const good = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-COND", stock_condition: "GOOD", location_slug: "STK-COND-O2" }));
        expect(good.items).toEqual([]);
    });

    test("GOOD filter keeps an FG whose GOOD balance is negative (BR19)", async () => {
        await prisma.fGStock.create({ data: { fg_id: ids.fg, location_id: ids.outlet2, stock_condition: "GOOD", period_month: periodMonth, qty: -1 } });

        const good = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-COND", stock_condition: "GOOD", location_slug: "STK-COND-O2" }));

        expect(good.items.map((row) => row.slug)).toEqual(["stk-test-cond-fg"]);
        expect(good.items.every((row) => ResponseFGStockSchema.safeParse(row).success)).toBe(true);
    });

    test("summary reads every condition from the rows of each exact month", async () => {
        const result = await stockService.summary(QueryFGStockSummarySchema.parse({ search: "STK-TEST-COND" }));
        const months = result.items.find((row) => row.slug === "stk-test-cond-fg")!.months;
        expect(months.at(-1)).toMatchObject({ total_qty: 80, good_qty: 67, reject_qty: 13, physical_qty: 80, available_qty: 67 });
        expect(months.at(-2)).toMatchObject({ total_qty: 999, available_qty: 999 });
        expect(months.at(0)).toMatchObject({ total_qty: 0, physical_qty: 0 });
    });

    test("list reads the exact month: the previous-month GOOD row is not counted", async () => {
        const result = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-COND" }));
        const item = result.items.find((row) => row.slug === "stk-test-cond-fg")!;
        expect(item.total).toBe(80);
        expect(item.last_balance ?? null).toBeNull();
    });
});

describe("stockService.adjust — conditions and idempotency (S05, ST-05/ST-10)", () => {
    const IDEM_ACTOR = { id: "fg-idem-actor", email: ACTOR };
    const OTHER_ACTOR = { id: "fg-idem-other", email: ACTOR };
    const ids = { fg: "", wh: "", outlet: "" };
    const fgSlug = "stk-test-idem-fg";
    const payload = (overrides: Partial<Parameters<typeof stockService.adjust>[0]> = {}) => ({
        fg_slug: fgSlug, location_slug: "stk-idem-fg-wh", mode: "IN" as const, qty: 5, reason: "Idem", idempotency_key: crypto.randomUUID(), ...overrides,
    });
    const stockOf = async (location_id: string, condition: "GOOD" | "REJECT") =>
        (await prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id: ids.fg, location_id, stock_condition: condition, period_month: periodMonth } } }))?.qty ?? null;

    async function cleanupIdem() {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "STK-TEST-IDEM" } } } });
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: "STK-TEST-IDEM" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-idem-fg-" } } });
        await prisma.outlet.deleteMany({ where: { code: { startsWith: "STK-IDEM-" } } });
    }

    beforeEach(async () => {
        await cleanupIdem();
        ids.fg = (await prisma.finishGood.create({ data: { code: "STK-TEST-IDEM-FG", slug: fgSlug, name: "Idem FG" } })).id;
        ids.wh = (await prisma.warehouse.create({ data: { slug: "stk-idem-fg-wh", name: "Idem FG WH", type: ["FINISH_GOODS"] } })).id;
        ids.outlet = (await prisma.outlet.create({ data: { code: "STK-IDEM-O1", slug: "stk-idem-o1", name: "Idem Outlet" } })).id;
    });
    afterEach(cleanupIdem);

    test("adjust changes GOOD only and keeps REJECT at a warehouse and an outlet", async () => {
        await prisma.fGStock.createMany({ data: [
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 20 },
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "REJECT", period_month: periodMonth, qty: 5 },
            { fg_id: ids.fg, location_id: ids.outlet, stock_condition: "REJECT", period_month: periodMonth, qty: 2 },
        ] });
        const result = await stockService.adjust(payload({ mode: "OUT", qty: 15 }), IDEM_ACTOR);
        expect(result).toMatchObject({ qty_before: 20, qty: 5, replayed: false });
        expect(await stockOf(ids.wh, "GOOD")).toBe(5);
        expect(await stockOf(ids.wh, "REJECT")).toBe(5);
        await stockService.adjust(payload({ location_slug: "STK-IDEM-O1", qty: 3 }), IDEM_ACTOR);
        expect(await stockOf(ids.outlet, "GOOD")).toBe(3);
        expect(await stockOf(ids.outlet, "REJECT")).toBe(2);
        await expect(stockService.adjust(payload({ mode: "OUT", qty: 6 }), IDEM_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
    });

    test("an identical retry posts once and replays the first result", async () => {
        const request = payload();
        const first = await stockService.adjust(request, IDEM_ACTOR);
        const retry = await stockService.adjust({ ...request }, IDEM_ACTOR);
        expect(retry).toEqual({ ...first, replayed: true });
        expect(await prisma.stockMovement.count({ where: { entity_id: ids.fg } })).toBe(1);
    });

    test("the same key with a different payload returns 409 IDEMPOTENCY_CONFLICT", async () => {
        const request = payload();
        await stockService.adjust(request, IDEM_ACTOR);
        await expect(stockService.adjust({ ...request, qty: 6 }, IDEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await stockOf(ids.wh, "GOOD")).toBe(5);
    });

    test("concurrent identical requests post once; keys are scoped per actor", async () => {
        const request = payload();
        const results = await Promise.all([stockService.adjust(request, IDEM_ACTOR), stockService.adjust({ ...request }, IDEM_ACTOR)]);
        expect(results.filter((r) => !r.replayed)).toHaveLength(1);
        expect((await stockService.adjust(request, OTHER_ACTOR)).replayed).toBe(false);
        expect(await stockOf(ids.wh, "GOOD")).toBe(10);
    });
});

// ─── Deterministic races (code review r1 F2/F3) ─────────────────────────
// A test transaction holds the FG row lock, so concurrent requests pass their early checks and wait.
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

async function holdFinishGoodLock(fgId: string): Promise<{ release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${fgId} FOR UPDATE`;
        taken();
        await released;
    }, { timeout: 20_000 });
    await lockTaken;
    return { release: async () => { release(); await holder; } };
}

describe("stockService.adjust — races (review r1 F2/F3)", () => {
    const RACE_ACTOR = { id: "fg-race-actor", email: ACTOR };
    const ids = { fg: "", wh: "" };

    async function cleanupRace() {
        await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
        await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "STK-TEST-RACE" } } } });
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: "STK-TEST-RACE" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-race-fg-" } } });
    }
    beforeEach(async () => {
        await cleanupRace();
        ids.fg = (await prisma.finishGood.create({ data: { code: "STK-TEST-RACE-FG", slug: "stk-test-race-fg", name: "Race FG" } })).id;
        ids.wh = (await prisma.warehouse.create({ data: { slug: "stk-race-fg-wh", name: "Race FG WH", type: ["RAW_MATERIAL", "FINISH_GOODS"] } })).id;
    });
    afterEach(cleanupRace);

    const request = (overrides: Partial<Parameters<typeof stockService.adjust>[0]> = {}) => ({
        fg_slug: "stk-test-race-fg", location_slug: "stk-race-fg-wh", mode: "IN" as const, qty: 5, reason: "Race", idempotency_key: crypto.randomUUID(), ...overrides,
    });

    test("a stock_role change and a concurrent adjust never both commit (F2)", async () => {
        // The one-QC guard (BR35) answers before the stock lock when another file made the QC Warehouse.
        await demoteQcWarehouse();
        const hold = await holdFinishGoodLock(ids.fg);
        const adjust = stockService.adjust(request(), RACE_ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        let roleSettled = false;
        const roleChange = warehouseService.update("stk-race-fg-wh", { stock_role: "QC_INCOMING" }, ACTOR, { all: true }).finally(() => { roleSettled = true; });
        await waitUntil(async () => roleSettled || (await lockWaiters()) >= 2);
        await hold.release();
        const [adjusted, changed] = await Promise.allSettled([adjust, roleChange]);

        expect(adjusted.status).toBe("fulfilled");
        expect(changed.status === "rejected" && changed.reason).toMatchObject({ statusCode: 400, code: "WAREHOUSE_STOCK_ROLE_LOCKED" });
        expect((await prisma.warehouse.findUniqueOrThrow({ where: { id: ids.wh } })).stock_role).toBe("STANDARD");
    });

    test("two identical OUT requests for the whole balance post once and replay (F3)", async () => {
        await prisma.fGStock.create({ data: { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 5 } });
        const body = request({ mode: "OUT", qty: 5 });
        const hold = await holdFinishGoodLock(ids.fg);
        const first = stockService.adjust(body, RACE_ACTOR);
        const second = stockService.adjust({ ...body }, RACE_ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await hold.release();
        const results = await Promise.all([first, second]);

        expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
        expect(new Set(results.map((r) => r.movement_id)).size).toBe(1);
        expect((await prisma.fGStock.findFirstOrThrow({ where: { fg_id: ids.fg, period_month: periodMonth } })).qty).toBe(0);
    });
});


describe("stockService.list — last balance of a month without a stock count (rm-stock BR8)", () => {
    const LB_ACTOR = "fg-stock-lb.test@test.local";
    const previousPeriod = addPeriodMonths(businessMonth(), -1);
    const previousMonth = new Date(`${previousPeriod}-01T00:00:00.000Z`);
    const twoMonthsBack = new Date(`${addPeriodMonths(businessMonth(), -2)}-01T00:00:00.000Z`);
    const ids = { fg: "", fgCounted: "", fgZero: "", wh: "", wh2: "" };

    async function cleanup() {
        await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: "STK-TEST-LB" } } } });
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: "STK-TEST-LB" } } });
        await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "stk-lb-fg-" } } });
    }

    beforeEach(async () => {
        await cleanup();
        ids.fg = (await prisma.finishGood.create({ data: { code: "STK-TEST-LB-A", slug: "stk-test-lb-a", name: "LB FG A" } })).id;
        ids.fgCounted = (await prisma.finishGood.create({ data: { code: "STK-TEST-LB-B", slug: "stk-test-lb-b", name: "LB FG B" } })).id;
        ids.fgZero = (await prisma.finishGood.create({ data: { code: "STK-TEST-LB-C", slug: "stk-test-lb-c", name: "LB FG C" } })).id;
        ids.wh = (await prisma.warehouse.create({ data: { slug: "stk-lb-fg-wh", name: "LB FG WH", type: ["FINISH_GOODS"], updated_by: LB_ACTOR } })).id;
        ids.wh2 = (await prisma.warehouse.create({ data: { slug: "stk-lb-fg-wh2", name: "LB FG WH2", type: ["FINISH_GOODS"], updated_by: LB_ACTOR } })).id;
        await prisma.fGStock.createMany({ data: [
            // A: no row this month. Latest per location and condition: wh GOOD 40 (previous month), wh REJECT 2, wh2 GOOD 8 (two months back).
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: twoMonthsBack, qty: 100 },
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: previousMonth, qty: 40 },
            { fg_id: ids.fg, location_id: ids.wh, stock_condition: "REJECT", period_month: previousMonth, qty: 2 },
            { fg_id: ids.fg, location_id: ids.wh2, stock_condition: "GOOD", period_month: twoMonthsBack, qty: 8 },
            // B: counted this month (a row of 0 still counts as a stock count).
            { fg_id: ids.fgCounted, location_id: ids.wh, stock_condition: "GOOD", period_month: previousMonth, qty: 30 },
            { fg_id: ids.fgCounted, location_id: ids.wh, stock_condition: "GOOD", period_month: periodMonth, qty: 0 },
            // C: no row this month, but the earlier balance is 0.
            { fg_id: ids.fgZero, location_id: ids.wh, stock_condition: "GOOD", period_month: previousMonth, qty: 0 },
        ] });
    });
    afterEach(cleanup);

    test("a month without a row reads 0 and carries the latest earlier physical total with its month", async () => {
        const result = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-LB" }));
        const bySlug = new Map(result.items.map((row) => [row.slug, row]));
        expect(bySlug.get("stk-test-lb-a")).toMatchObject({ total: 0, physical_qty: 0, locations: [] });
        expect(bySlug.get("stk-test-lb-a")!.last_balance).toEqual({ period_month: previousPeriod, physical_qty: 50 });
        expect(bySlug.get("stk-test-lb-b")!.last_balance ?? null).toBeNull();
        expect(bySlug.get("stk-test-lb-c")!.last_balance ?? null).toBeNull();
        expect(result.items.every((row) => ResponseFGStockSchema.safeParse(row).success)).toBe(true);
    });

    test("the location filter limits the last balance to that location", async () => {
        const result = await stockService.list(QueryFGStockSchema.parse({ search: "STK-TEST-LB-A", location_slug: "stk-lb-fg-wh2" }));
        expect(result.items[0]!.last_balance).toEqual({ period_month: addPeriodMonths(businessMonth(), -2), physical_qty: 8 });
    });
});
