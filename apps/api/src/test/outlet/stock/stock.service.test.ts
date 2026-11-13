import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { NotFoundError } from "../../../lib/errors.js";
import { QueryOutletStockSchema, QueryOutletStockDetailSchema, ResponseOutletStockDetailSchema } from "@erp/shared/outlet/stock/stock.schema";
import * as stockService from "../../../modules/application/outlet/stock/stock.service.js";

const P = "OSTK-";
const month = (m: string) => new Date(`${m}-01T00:00:00.000Z`);
const ids = { a: "", b: "", d: "", big: "", trashed: "", wh: "", fg1: "", fg2: "", fg3: "", fg4: "" };

beforeAll(async () => {
    await cleanup();
    const cat = await prisma.finishGoodCategory.upsert({ where: { slug: "ostk-cat" }, update: {}, create: { slug: "ostk-cat", name: "OSTK Cat" } });
    const size = await prisma.finishGoodSize.upsert({ where: { size: 9050 }, update: {}, create: { size: 9050 } });
    const unit = await prisma.unit.upsert({ where: { slug: "ostk-ml" }, update: {}, create: { slug: "ostk-ml", name: "ml" } });
    const outlet = (code: string, extra: object = {}) => prisma.outlet.create({ data: { code: `${P}${code}`, slug: `ostk-${code.toLowerCase()}`, name: `OSTK ${code}`, ...extra } });
    ids.a = (await outlet("A")).id;
    ids.b = (await outlet("B", { type: "ONLINE" })).id;
    ids.d = (await outlet("D")).id;
    ids.big = (await outlet("BIG", { type: "POPUP" })).id;
    ids.trashed = (await outlet("T", { deleted_at: new Date() })).id;
    ids.wh = (await prisma.warehouse.create({ data: { slug: "ostk-wh", name: "OSTK WH", type: ["FINISH_GOODS"] } })).id;
    const fg = (code: string, extra: object = {}) => prisma.finishGood.create({ data: { code: `${P}${code}`, slug: `ostk-${code.toLowerCase()}`, name: `OSTK ${code}`, category_id: cat.id, size_id: size.id, unit_id: unit.id, ...extra } });
    ids.fg1 = (await fg("FG1")).id;
    ids.fg2 = (await fg("FG2")).id;
    ids.fg3 = (await fg("FG3", { deleted_at: new Date() })).id;
    ids.fg4 = (await fg("FG4")).id;
    await prisma.fGStock.createMany({ data: [
        { fg_id: ids.fg1, location_id: ids.a, period_month: month("2026-08"), qty: 10 },
        { fg_id: ids.fg1, location_id: ids.a, period_month: month("2026-10"), qty: 7 },
        { fg_id: ids.fg1, location_id: ids.a, period_month: month("2026-12"), qty: 99 },
        { fg_id: ids.fg2, location_id: ids.a, period_month: month("2026-09"), qty: 0 },
        { fg_id: ids.fg3, location_id: ids.a, period_month: month("2026-10"), qty: 50 },
        // The zero row keeps include_zero covered; the negative GOOD case (BR19) adds its own row in its test.
        { fg_id: ids.fg4, location_id: ids.a, period_month: month("2026-10"), qty: 0 },
        { fg_id: ids.fg1, location_id: ids.wh, period_month: month("2026-10"), qty: 500 },
        { fg_id: ids.fg1, location_id: ids.d, period_month: month("2026-10"), qty: 20 },
        { fg_id: ids.fg2, location_id: ids.d, period_month: month("2026-10"), qty: 30 },
        { fg_id: ids.fg2, location_id: ids.trashed, period_month: month("2026-10"), qty: 5 },
        { fg_id: ids.fg1, location_id: ids.big, period_month: month("2026-10"), qty: 1_500_000_000 },
        { fg_id: ids.fg2, location_id: ids.big, period_month: month("2026-10"), qty: 1_500_000_000 },
    ] });
});

afterAll(cleanup);

async function cleanup() {
    const outlets = await prisma.outlet.findMany({ where: { code: { startsWith: P } }, select: { id: true } });
    const wh = await prisma.warehouse.findMany({ where: { slug: "ostk-wh" }, select: { id: true } });
    await prisma.fGStock.deleteMany({ where: { location_id: { in: [...outlets, ...wh].map((row) => row.id) } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.warehouse.deleteMany({ where: { slug: "ostk-wh" } });
}

const summary = (input: Record<string, unknown>) => stockService.list(QueryOutletStockSchema.parse({ search: P, ...input }));

describe("stockService.list", () => {
    test("as-of P aggregates per outlet and keeps outlets without stock at zero", async () => {
        const result = await summary({ period_month: "2026-10" });
        expect(result.total).toBe(4);
        const byCode = new Map(result.items.map((row) => [row.code, row]));
        expect(byCode.get(`${P}A`)).toMatchObject({ sku_count: 1, total_qty: 7, type: "RETAIL" });
        expect(byCode.get(`${P}A`)?.last_updated_at).toBeInstanceOf(Date);
        expect(byCode.get(`${P}B`)).toMatchObject({ sku_count: 0, total_qty: 0, last_updated_at: null });
        expect(byCode.get(`${P}D`)).toMatchObject({ sku_count: 2, total_qty: 50 });
        expect(byCode.has(`${P}T`)).toBe(false);
    });

    test("P reads the rows of its own month only: no earlier row is carried, no later row counts (rm-stock BR10)", async () => {
        const result = await summary({ period_month: "2026-09" });
        // A: August 10 is not carried into September; its September row is 0.
        expect(result.items.find((row) => row.code === `${P}A`)).toMatchObject({ sku_count: 0, total_qty: 0 });
        expect(result.items.find((row) => row.code === `${P}D`)).toMatchObject({ sku_count: 0, total_qty: 0, last_updated_at: null });
    });

    test("warehouse stock and deleted FG never count for an outlet", async () => {
        const result = await summary({ period_month: "2026-10" });
        const a = result.items.find((row) => row.code === `${P}A`);
        expect(a?.total_qty).toBe(7);
    });

    test("sort by total_qty desc paginates in SQL", async () => {
        const page1 = await summary({ period_month: "2026-10", sortBy: "total_qty", sortOrder: "desc", take: "1", page: "1" });
        const page2 = await summary({ period_month: "2026-10", sortBy: "total_qty", sortOrder: "desc", take: "1", page: "2" });
        expect(page1.items.map((row) => row.code)).toEqual([`${P}BIG`]);
        expect(page2.items.map((row) => row.code)).toEqual([`${P}D`]);
        expect(page2.total).toBe(4);
    });

    test("total_qty above int4 does not overflow", async () => {
        const result = await summary({ period_month: "2026-10", type: "POPUP" });
        expect(result.items[0]).toMatchObject({ code: `${P}BIG`, sku_count: 2, total_qty: 3_000_000_000 });
    });

    test("type filter and literal wildcard search", async () => {
        const online = await summary({ period_month: "2026-10", type: "ONLINE" });
        expect(online.items.map((row) => row.code)).toEqual([`${P}B`]);
        const wildcard = await stockService.list(QueryOutletStockSchema.parse({ search: "OSTK%", period_month: "2026-10" }));
        expect(wildcard.total).toBe(0);
    });
});

const detailOf = (slug: string, input: Record<string, unknown> = {}) =>
    stockService.detail(slug, QueryOutletStockDetailSchema.parse({ period_month: "2026-10", ...input }));

describe("stockService.detail", () => {
    test("default hides qty <= 0 and returns FG metadata", async () => {
        const result = await detailOf("ostk-a");
        expect(result.outlet).toEqual({ slug: "ostk-a", code: `${P}A`, name: "OSTK A", type: "RETAIL" });
        expect(result.period_month).toBe("2026-10");
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({ fg_code: `${P}FG1`, qty: 7, category_name: "OSTK Cat", size: 9050, unit_name: "ml" });
        expect(result.summary).toMatchObject({ sku_count: 1, total_qty: 7 });
        expect(result.total).toBe(1);
    });

    test("default shows a negative GOOD balance and hides only qty 0 (BR19)", async () => {
        const row = await prisma.fGStock.create({ data: { fg_id: ids.fg4, location_id: ids.a, period_month: month("2026-11"), qty: -1 } });
        try {
            const result = await detailOf("ostk-a", { period_month: "2026-11", sortBy: "qty", sortOrder: "asc" });

            // FG1 has no November row, so its October 7 is not carried (rm-stock BR10).
            expect(result.items.map((item) => [item.fg_code, item.qty])).toEqual([[`${P}FG4`, -1]]);
            expect(ResponseOutletStockDetailSchema.safeParse(result).success).toBe(true);
        } finally {
            await prisma.fGStock.delete({ where: { id: row.id } });
        }
    });

    test("include_zero shows zero rows but not deleted FG", async () => {
        const result = await detailOf("ostk-a", { include_zero: "true", sortBy: "qty", sortOrder: "asc" });
        // FG2 has only a September row, so it is not in October (rm-stock BR10).
        expect(result.items.map((row) => [row.fg_code, row.qty])).toEqual([[`${P}FG4`, 0], [`${P}FG1`, 7]]);
        expect(result.total).toBe(2);
    });

    test("summary ignores search while items and total follow it", async () => {
        const result = await detailOf("ostk-d", { search: "FG2" });
        expect(result.items.map((row) => row.fg_code)).toEqual([`${P}FG2`]);
        expect(result.total).toBe(1);
        expect(result.summary).toMatchObject({ sku_count: 2, total_qty: 50 });
    });

    test("rows after P are not read and warehouse stock does not leak", async () => {
        // October reads 7: the December 99 is after P (rm-stock BR10).
        const result = await detailOf("ostk-a", { period_month: "2026-10" });
        expect(result.items.find((row) => row.fg_code === `${P}FG1`)?.qty).toBe(7);
        const d = await detailOf("ostk-d", { search: "FG1" });
        expect(d.items[0]?.qty).toBe(20);
    });

    test("detail summary total above int4 does not overflow", async () => {
        const result = await detailOf("ostk-big");
        expect(result.summary).toMatchObject({ sku_count: 2, total_qty: 3_000_000_000 });
    });

    test("outlet without stock returns empty items and zero summary", async () => {
        const result = await detailOf("ostk-b");
        expect(result.items).toEqual([]);
        expect(result.summary).toEqual({
            sku_count: 0, total_qty: 0, good_qty: 0, reject_qty: 0, physical_qty: 0, available_qty: 0, last_updated_at: null,
        });
    });

    test("trashed or unknown outlet throws NotFoundError", async () => {
        await expect(detailOf("ostk-t")).rejects.toBeInstanceOf(NotFoundError);
        await expect(detailOf("ostk-none")).rejects.toBeInstanceOf(NotFoundError);
    });
});

describe("condition balances (S04, ST-03)", () => {
    const C = "OSTKC-";
    const cond = { o1: "", o2: "", fg1: "", fg2: "" };

    async function cleanupConditions() {
        const outlets = await prisma.outlet.findMany({ where: { code: { startsWith: C } }, select: { id: true } });
        await prisma.fGStock.deleteMany({ where: { location_id: { in: outlets.map((row) => row.id) } } });
        await prisma.finishGood.deleteMany({ where: { code: { startsWith: C } } });
        await prisma.outlet.deleteMany({ where: { code: { startsWith: C } } });
    }

    beforeAll(async () => {
        await cleanupConditions();
        cond.o1 = (await prisma.outlet.create({ data: { code: `${C}1`, slug: "ostkc-1", name: "OSTKC 1" } })).id;
        cond.o2 = (await prisma.outlet.create({ data: { code: `${C}2`, slug: "ostkc-2", name: "OSTKC 2" } })).id;
        cond.fg1 = (await prisma.finishGood.create({ data: { code: `${C}FG1`, slug: "ostkc-fg1", name: "OSTKC FG1" } })).id;
        cond.fg2 = (await prisma.finishGood.create({ data: { code: `${C}FG2`, slug: "ostkc-fg2", name: "OSTKC FG2" } })).id;
        // The readers use the exact period month (rm-stock BR10). The September rows must not reach October.
        await prisma.fGStock.createMany({ data: [
            { fg_id: cond.fg1, location_id: cond.o1, stock_condition: "GOOD", period_month: month("2026-10"), qty: 20 },
            { fg_id: cond.fg1, location_id: cond.o1, stock_condition: "REJECT", period_month: month("2026-10"), qty: 5 },
            { fg_id: cond.fg2, location_id: cond.o1, stock_condition: "REJECT", period_month: month("2026-10"), qty: 2 },
            { fg_id: cond.fg1, location_id: cond.o2, stock_condition: "REJECT", period_month: month("2026-10"), qty: 1 },
            { fg_id: cond.fg2, location_id: cond.o2, stock_condition: "GOOD", period_month: month("2026-09"), qty: 40 },
        ] });
    });
    afterAll(cleanupConditions);

    test("summary separates GOOD and REJECT per outlet; total_qty stays physical", async () => {
        const result = await stockService.list(QueryOutletStockSchema.parse({ search: C, period_month: "2026-10" }));
        const byCode = new Map(result.items.map((row) => [row.code, row]));
        expect(byCode.get(`${C}1`)).toMatchObject({ sku_count: 2, total_qty: 27, good_qty: 20, reject_qty: 7, physical_qty: 27, available_qty: 20 });
        expect(byCode.get(`${C}2`)).toMatchObject({ sku_count: 1, total_qty: 1, good_qty: 0, reject_qty: 1, physical_qty: 1, available_qty: 0 });
    });

    test("detail items and summary carry GOOD and REJECT; qty stays physical", async () => {
        const result = await stockService.detail("ostkc-1", QueryOutletStockDetailSchema.parse({ period_month: "2026-10", sortBy: "code" }));
        expect(result.items.map((row) => [row.fg_code, row.qty, row.good_qty, row.reject_qty, row.available_qty])).toEqual([
            [`${C}FG1`, 25, 20, 5, 20],
            [`${C}FG2`, 2, 0, 2, 0],
        ]);
        expect(result.summary).toMatchObject({ sku_count: 2, total_qty: 27, good_qty: 20, reject_qty: 7, physical_qty: 27, available_qty: 20 });
        expect(result.total).toBe(2);
    });
});
