import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { QueryOutletStockSchema } from "@erp/shared/outlet/stock/stock.schema";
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
        { fg_id: ids.fg4, location_id: ids.a, period_month: month("2026-10"), qty: -3 },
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

    test("an earlier P reads the older row and ignores rows after P", async () => {
        const result = await summary({ period_month: "2026-09" });
        expect(result.items.find((row) => row.code === `${P}A`)).toMatchObject({ sku_count: 1, total_qty: 10 });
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
