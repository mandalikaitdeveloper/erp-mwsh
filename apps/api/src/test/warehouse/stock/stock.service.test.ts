import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseWarehouseStockSchema, type QueryWarehouseStockDTO } from "@erp/shared/warehouse/stock/stock.schema";
import * as stockService from "../../../modules/application/warehouse/stock/stock.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";

// Warehouse stock read (access-scope AC10-AC14): the balance per item and condition for one period month.
const P = "WSTK-";
const FG_WH = "wstk-fg";
const RM_WH = "wstk-rm";
const BOTH_WH = "wstk-both";
const PERIOD = new Date("2026-11-01T00:00:00.000Z");
const OTHER_PERIOD = new Date("2026-10-01T00:00:00.000Z");
const ALL: WarehouseScope = { all: true };

const query = (overrides: Partial<QueryWarehouseStockDTO> = {}): QueryWarehouseStockDTO => ({
    include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc", period_month: "2026-11", ...overrides,
});

async function cleanup() {
    const warehouses = await prisma.warehouse.findMany({ where: { slug: { startsWith: "wstk-" } }, select: { id: true } });
    const ids = warehouses.map((w) => w.id);
    await prisma.fGStock.deleteMany({ where: { location_id: { in: ids } } });
    await prisma.rMStock.deleteMany({ where: { location_id: { in: ids } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "wstk-" } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "wstk-" } } });
}

beforeAll(async () => {
    await cleanup();
    const fgWh = await prisma.warehouse.create({ data: { slug: FG_WH, name: `${P}FG`, type: ["FINISH_GOODS"], updated_by: "t@test.local" } });
    const rmWh = await prisma.warehouse.create({ data: { slug: RM_WH, name: `${P}RM`, type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
    await prisma.warehouse.create({ data: { slug: BOTH_WH, name: `${P}BOTH`, type: ["RAW_MATERIAL", "FINISH_GOODS"], updated_by: "t@test.local" } });

    const fgA = await prisma.finishGood.create({ data: { code: `${P}FG-A`, slug: "wstk-fg-a", name: "Wstk Parfum A" } });
    const fgB = await prisma.finishGood.create({ data: { code: `${P}FG-B`, slug: "wstk-fg-b", name: "Wstk Parfum B" } });
    const fgZero = await prisma.finishGood.create({ data: { code: `${P}FG-Z`, slug: "wstk-fg-z", name: "Wstk Parfum Zero" } });
    const fgTrash = await prisma.finishGood.create({ data: { code: `${P}FG-T`, slug: "wstk-fg-t", name: "Wstk Parfum Trash", deleted_at: new Date() } });
    await prisma.fGStock.createMany({
        data: [
            { fg_id: fgA.id, location_id: fgWh.id, stock_condition: "GOOD", period_month: PERIOD, qty: 10 },
            { fg_id: fgA.id, location_id: fgWh.id, stock_condition: "REJECT", period_month: PERIOD, qty: 2 },
            { fg_id: fgA.id, location_id: fgWh.id, stock_condition: "GOOD", period_month: OTHER_PERIOD, qty: 99 },
            { fg_id: fgB.id, location_id: fgWh.id, stock_condition: "GOOD", period_month: PERIOD, qty: 5 },
            { fg_id: fgZero.id, location_id: fgWh.id, stock_condition: "GOOD", period_month: PERIOD, qty: 0 },
            { fg_id: fgTrash.id, location_id: fgWh.id, stock_condition: "GOOD", period_month: PERIOD, qty: 7 },
        ],
    });

    const rmA = await prisma.rawMaterial.create({ data: { barcode: `${P}RM-A`, slug: "wstk-rm-a", name: "Wstk Bibit A" } });
    const rmNoBarcode = await prisma.rawMaterial.create({ data: { slug: "wstk-rm-b", name: "Wstk Bibit B" } });
    await prisma.rMStock.createMany({
        data: [
            { rm_id: rmA.id, location_id: rmWh.id, stock_condition: "GOOD", period_month: PERIOD, qty: "12.50" },
            { rm_id: rmA.id, location_id: rmWh.id, stock_condition: "HOLD", period_month: PERIOD, qty: "3.25" },
            { rm_id: rmA.id, location_id: rmWh.id, stock_condition: "REJECT", period_month: PERIOD, qty: "1.00" },
            { rm_id: rmNoBarcode.id, location_id: rmWh.id, stock_condition: "GOOD", period_month: PERIOD, qty: "4.00" },
        ],
    });
});

afterAll(cleanup);

describe("warehouse stock service", () => {
    test("AC13: an FG Warehouse returns FG rows with GOOD and REJECT of the exact period month", async () => {
        const res = await stockService.read(FG_WH, query(), ALL);
        expect(ResponseWarehouseStockSchema.safeParse(res).success).toBe(true);
        expect(res).toMatchObject({
            warehouse: { slug: FG_WH, name: `${P}FG`, type: ["FINISH_GOODS"] },
            item_type: "FG",
            period_month: "2026-11",
            total: 2,
            page: 1,
            take: 25,
        });
        expect(res.items.map((i) => i.code)).toEqual([`${P}FG-A`, `${P}FG-B`]);
        expect(res.items[0]).toMatchObject({ name: "Wstk Parfum A", good_qty: 10, reject_qty: 2, hold_qty: null, total_qty: 12 });
        expect(res.totals).toEqual({ total_good: 15, total_hold: null, total_reject: 2 });
    });

    test("a month without rows reads empty, and the other month reads its own rows", async () => {
        const empty = await stockService.read(FG_WH, query({ period_month: "2026-09" }), ALL);
        expect(empty).toMatchObject({ items: [], total: 0, totals: { total_good: 0, total_reject: 0 } });
        const october = await stockService.read(FG_WH, query({ period_month: "2026-10" }), ALL);
        expect(october.items.map((i) => [i.code, i.good_qty])).toEqual([[`${P}FG-A`, 99]]);
    });

    test("AC14: an RM Warehouse returns RM rows with HOLD, code falls back to the slug without a barcode", async () => {
        const res = await stockService.read(RM_WH, query({ sortBy: "total_qty", sortOrder: "desc" }), ALL);
        expect(ResponseWarehouseStockSchema.safeParse(res).success).toBe(true);
        expect(res.item_type).toBe("RM");
        expect(res.items.map((i) => i.code)).toEqual([`${P}RM-A`, "wstk-rm-b"]);
        expect(res.items[0]).toMatchObject({ good_qty: 12.5, hold_qty: 3.25, reject_qty: 1, total_qty: 16.75 });
        expect(res.items[1]).toMatchObject({ good_qty: 4, hold_qty: 0, reject_qty: 0, total_qty: 4 });
        expect(res.items.some((i) => i.code.startsWith(`${P}FG`))).toBe(false);
        expect(res.totals).toEqual({ total_good: 16.5, total_hold: 3.25, total_reject: 1 });
    });

    test("include_zero shows zero rows; a trashed FG never shows", async () => {
        const res = await stockService.read(FG_WH, query({ include_zero: true }), ALL);
        expect(res.items.map((i) => i.code)).toEqual([`${P}FG-A`, `${P}FG-B`, `${P}FG-Z`]);
    });

    test("search matches code or name literally, and paging with the total count", async () => {
        const byName = await stockService.read(FG_WH, query({ search: "parfum b" }), ALL);
        expect(byName.items.map((i) => i.code)).toEqual([`${P}FG-B`]);
        const wildcard = await stockService.read(FG_WH, query({ search: "%" }), ALL);
        expect(wildcard.total).toBe(0);
        const paged = await stockService.read(FG_WH, query({ take: 1, page: 2 }), ALL);
        expect(paged).toMatchObject({ total: 2, page: 2, take: 1 });
        expect(paged.items.map((i) => i.code)).toEqual([`${P}FG-B`]);
        const sorted = await stockService.read(FG_WH, query({ sortBy: "good_qty", sortOrder: "desc" }), ALL);
        expect(sorted.items.map((i) => i.code)).toEqual([`${P}FG-A`, `${P}FG-B`]);
    });

    test("item_type defaults to the first Warehouse type; a Warehouse with two types serves both", async () => {
        const defaulted = await stockService.read(BOTH_WH, query(), ALL);
        expect(defaulted.item_type).toBe("RM");
        const fg = await stockService.read(BOTH_WH, query({ item_type: "FG" }), ALL);
        expect(fg.item_type).toBe("FG");
    });

    test("item_type that is not a type of the Warehouse answers 422", async () => {
        await expect(stockService.read(FG_WH, query({ item_type: "RM" }), ALL)).rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR" });
        await expect(stockService.read(RM_WH, query({ item_type: "FG" }), ALL)).rejects.toMatchObject({ statusCode: 422 });
    });

    test("S12: an RM balance with two decimals keeps its exact value, in rows and totals", async () => {
        const wh = await prisma.warehouse.create({ data: { slug: "wstk-dec", name: `${P}DEC`, type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${P}RM-DEC`, slug: "wstk-rm-dec", name: "Wstk Bibit Desimal" } });
        await prisma.rMStock.createMany({
            data: [
                { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: PERIOD, qty: "123456789012.34" },
                { rm_id: rm.id, location_id: wh.id, stock_condition: "HOLD", period_month: PERIOD, qty: "0.07" },
            ],
        });
        const res = await stockService.read("wstk-dec", query(), ALL);
        expect(res.items[0]).toMatchObject({ good_qty: 123456789012.34, hold_qty: 0.07, total_qty: 123456789012.41 });
        expect(res.totals).toEqual({ total_good: 123456789012.34, total_hold: 0.07, total_reject: 0 });
    });

    test("S12: a balance above the safe range fails loudly instead of losing cents", async () => {
        const wh = await prisma.warehouse.create({ data: { slug: "wstk-huge", name: `${P}HUGE`, type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
        const rm = await prisma.rawMaterial.create({ data: { barcode: `${P}RM-HUGE`, slug: "wstk-rm-huge", name: "Wstk Bibit Besar" } });
        await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: PERIOD, qty: "99999999999999.99" } });
        await expect(stockService.read("wstk-huge", query(), ALL)).rejects.toThrow("melebihi batas angka aman");
    });

    test("D10: rows with the same code and the same sort value keep a stable order by item id, across pages", async () => {
        const wh = await prisma.warehouse.create({ data: { slug: "wstk-tie", name: `${P}TIE`, type: ["RAW_MATERIAL"], updated_by: "t@test.local" } });
        // The RM code is COALESCE(barcode, slug), so the barcode of one RM can equal the slug of another.
        // Per code k: RM "a" has barcode `wstk-tie-k`; RM "b" has no barcode and slug `wstk-tie-k`. Same code, same qty.
        const ids: Record<string, [string, string]> = {};
        for (let k = 0; k < 8; k += 1) {
            const a = await prisma.rawMaterial.create({ data: { barcode: `wstk-tie-${k}`, slug: `wstk-tie-a-${k}`, name: `Wstk Tie A${k}` } });
            const b = await prisma.rawMaterial.create({ data: { slug: `wstk-tie-${k}`, name: `Wstk Tie B${k}` } });
            await prisma.rMStock.createMany({
                data: [a, b].map((rm) => ({ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD" as const, period_month: PERIOD, qty: "5.00" })),
            });
            ids[`wstk-tie-${k}`] = [a.name, b.name].map((name, i) => [name, [a, b][i]!.id] as const)
                .sort((x, y) => (x[1] < y[1] ? -1 : 1)).map((x) => x[0]) as [string, string];
        }
        const names: string[] = [];
        for (let page = 1; page <= 16; page += 1) {
            const res = await stockService.read("wstk-tie", query({ take: 1, page, sortBy: "good_qty" }), ALL);
            names.push(...res.items.map((i) => i.name));
        }
        // Code ASC first, then item id ASC inside the pair; no row repeats or goes missing.
        const expected = Array.from({ length: 8 }, (_, k) => ids[`wstk-tie-${k}`]!).flat();
        expect(names).toEqual(expected);
    });

    test("a missing, trashed, or out-of-scope Warehouse answers 404", async () => {
        await expect(stockService.read("wstk-missing", query(), ALL)).rejects.toMatchObject({ statusCode: 404 });
        await expect(stockService.read(RM_WH, query(), { all: false, slugs: [FG_WH] })).rejects.toMatchObject({ statusCode: 404 });
        await expect(stockService.read(RM_WH, query(), { all: false, slugs: [] })).rejects.toMatchObject({ statusCode: 404 });
        expect((await stockService.read(FG_WH, query(), { all: false, slugs: [FG_WH] })).total).toBe(2);
        await prisma.warehouse.update({ where: { slug: BOTH_WH }, data: { deleted_at: new Date() } });
        try {
            await expect(stockService.read(BOTH_WH, query(), ALL)).rejects.toMatchObject({ statusCode: 404 });
        } finally {
            await prisma.warehouse.update({ where: { slug: BOTH_WH }, data: { deleted_at: null } });
        }
    });
});
