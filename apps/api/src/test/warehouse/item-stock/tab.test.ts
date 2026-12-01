import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { QueryItemStockTabSchema } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import prisma from "../../../config/prisma.js";
import * as tabService from "../../../modules/application/warehouse/item-stock/tab/tab.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import {
    NOV, OCT, cleanupItemStock, findRow, newItem, newWarehouse, postStock, restoreItem, trashItem,
} from "./stock.fixture.js";

// Detail Gudang tab "Stok" of item stock: the service (docs/modules/warehouse/item-stock/api.md → Tab).
// Covers BR20 (exact month), BR24 (scope, AB4), BR27 (any item in any Warehouse, AC27), BR33 (both item types, AC36),
// BR40 (trashed item hidden; trashed or system Warehouse answers 404), include_zero, the totals of the filtered set,
// the page window (AC36 API part), and the statement count of D09.

const P = "ist-";
const SBY = `${P}gfg-sby`;
const PRD = `${P}grm-prd`;
const TRS = `${P}gfg-trs`;
const BULK = `${P}gfg-bulk`;
const ALL: WarehouseScope = { all: true };
const ONLY_SBY: WarehouseScope = { all: false, slugs: [SBY] };

const tabQuery = (params: Record<string, string> = {}) => QueryItemStockTabSchema.parse({ period_month: "2026-11", ...params });

describe("item stock tab service (Detail Gudang, BR20, BR27, BR33, BR40)", () => {
    beforeAll(async () => {
        await cleanupItemStock(P);
        const sbyId = await newWarehouse({ slug: SBY, name: "IST Sidoarjo", types: ["FINISH_GOODS"] });
        const prdId = await newWarehouse({ slug: PRD, name: "IST Produksi", types: ["RAW_MATERIAL"] });
        await newWarehouse({ slug: TRS, name: "IST Sampah", types: ["FINISH_GOODS"] });
        const bulkId = await newWarehouse({ slug: BULK, name: "IST Bulk", types: ["FINISH_GOODS"] });

        const gor = await newItem("FG", `${P}GOR-30`, `${P}Gor 30`);
        const ktb = await newItem("FG", `${P}KTB-OTB`, `${P}Ktb Otb`);
        const abc = await newItem("FG", `${P}ABC-10`, `${P}Abc 10`);
        const oct = await newItem("FG", `${P}OCT-6`, `${P}Oct 6`);
        await newItem("FG", `${P}NEW-01`, `${P}New 01`);
        const del = await newItem("FG", `${P}DEL-01`, `${P}Del 01`);
        const fo = await newItem("RM", `${P}FO-AAA`, `${P}Fo Aaa`);

        await postStock(sbyId, [
            { itemId: gor, itemType: "FG", period: NOV, delta: 10 },
            { itemId: ktb, itemType: "FG", period: NOV, delta: 12 },
            { itemId: abc, itemType: "FG", condition: "REJECT", period: NOV, delta: 2 },
            { itemId: oct, itemType: "FG", period: OCT, delta: 6 },
            { itemId: del, itemType: "FG", period: NOV, delta: 3 },
            { itemId: fo, itemType: "RM", period: NOV, delta: 5 },
        ]);
        await postStock(prdId, [
            { itemId: ktb, itemType: "FG", period: NOV, delta: 12 },
        ]);
        await trashItem(del);

        // 30 FG items with one unit each, for the page window (AC36 API part).
        const bulkLines = [];
        for (let index = 1; index <= 30; index += 1) {
            const id = await newItem("FG", `${P}BULK-${String(index).padStart(2, "0")}`, `${P}Bulk ${index}`);
            bulkLines.push({ itemId: id, itemType: "FG" as const, period: NOV, delta: 1 });
        }
        await postStock(bulkId, bulkLines);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
    });

    test("AC27: an FG item and an RM item show in the Warehouse where they hold stock, with their item_type", async () => {
        const result = await tabService.readTab(SBY, tabQuery(), ALL);

        expect(findRow(result.items, `${P}KTB-OTB`)).toMatchObject({ item_type: "FG", good_qty: 12, total_qty: 12 });
        expect(findRow(result.items, `${P}FO-AAA`)).toMatchObject({ item_type: "RM", good_qty: 5, total_qty: 5 });
    });

    test("AC27: the same FG item shows in a second Warehouse with its own balance", async () => {
        const result = await tabService.readTab(PRD, tabQuery(), ALL);

        expect(findRow(result.items, `${P}KTB-OTB`)).toMatchObject({ good_qty: 12 });
        expect(result.items.some((row) => row.sku === `${P}FO-AAA`)).toBe(false);
        expect(result.warehouse).toEqual({ slug: PRD, name: "IST Produksi" });
    });

    test("AC36 API part: 30 rows at 25 per page: page 2 holds 5 rows and the total is 30", async () => {
        const first = await tabService.readTab(BULK, tabQuery({ page: "1", take: "25", sortBy: "sku" }), ALL);
        const second = await tabService.readTab(BULK, tabQuery({ page: "2", take: "25", sortBy: "sku" }), ALL);

        expect(first.items).toHaveLength(25);
        expect(second.items).toHaveLength(5);
        expect(second.total).toBe(30);
        expect(second.page).toBe(2);
    });

    test("BR20: the balance of the exact month only; an October balance is not in November", async () => {
        const october = await tabService.readTab(SBY, tabQuery({ period_month: "2026-10" }), ALL);
        const november = await tabService.readTab(SBY, tabQuery(), ALL);

        expect(findRow(october.items, `${P}OCT-6`)).toMatchObject({ good_qty: 6 });
        expect(november.items.some((row) => row.sku === `${P}OCT-6`)).toBe(false);
    });

    test("BR40: a trashed item is hidden from the tab; a restore shows it again", async () => {
        const hidden = await tabService.readTab(SBY, tabQuery({ include_zero: "true" }), ALL);
        expect(hidden.items.some((row) => row.sku === `${P}DEL-01`)).toBe(false);

        const rst = await newItem("FG", `${P}RST-01`, `${P}Rst 01`);
        const rstWarehouse = await prisma.warehouse.findUniqueOrThrow({ where: { slug: SBY }, select: { id: true } });
        await postStock(rstWarehouse.id, [{ itemId: rst, itemType: "FG", period: NOV, delta: 4 }]);
        await trashItem(rst);
        expect((await tabService.readTab(SBY, tabQuery(), ALL)).items.some((row) => row.sku === `${P}RST-01`)).toBe(false);

        await restoreItem(rst);
        const restored = await tabService.readTab(SBY, tabQuery(), ALL);
        expect(findRow(restored.items, `${P}RST-01`)).toMatchObject({ good_qty: 4 });
        // Trash it again so the later tests of this file see the same rows as before.
        await trashItem(rst);
    });

    test("BR40: a Warehouse in Trash answers 404", async () => {
        await prisma.warehouse.update({ where: { slug: TRS }, data: { deleted_at: new Date() } });

        await expect(tabService.readTab(TRS, tabQuery(), ALL)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        await prisma.warehouse.update({ where: { slug: TRS }, data: { deleted_at: null } });
    });

    test("BR40: the system Warehouse Dalam Perjalanan answers 404", async () => {
        const inTransit = await prisma.warehouse.findFirstOrThrow({ where: { stock_role: "IN_TRANSIT" }, select: { slug: true } });

        await expect(tabService.readTab(inTransit.slug, tabQuery(), ALL)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
    });

    test("AB4: a Warehouse outside the scope answers 404 like a missing one", async () => {
        await expect(tabService.readTab(PRD, tabQuery(), ONLY_SBY)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
        const inScope = await tabService.readTab(SBY, tabQuery(), ONLY_SBY);
        expect(inScope.items.length).toBeGreaterThan(0);
    });

    test("include_zero: an item with no stock in the Warehouse is hidden by default and listed with 0 when asked", async () => {
        const hidden = await tabService.readTab(SBY, tabQuery(), ALL);
        expect(hidden.items.some((row) => row.sku === `${P}NEW-01`)).toBe(false);

        const shown = await tabService.readTab(SBY, tabQuery({ include_zero: "true", search: "NEW-01" }), ALL);
        const zero = findRow(shown.items, `${P}NEW-01`);
        expect(zero).toMatchObject({ good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0 });
        expect(zero.updated_at).toBeInstanceOf(Date);
    });

    test("totals sum the filtered set, not the page, and an item_type filter keeps one type", async () => {
        // Take 1 leaves two of the three FG rows out of the page. The totals must still hold all three.
        const result = await tabService.readTab(SBY, tabQuery({ item_type: "FG", take: "1" }), ALL);

        expect(result.items.map((row) => row.sku)).toEqual([`${P}ABC-10`]);
        expect(result.total).toBe(3);
        expect(result.totals).toEqual({ total_good: 22, total_hold: 0, total_reject: 2 });
    });

    test("sortBy total_qty desc orders the rows by their month total", async () => {
        const result = await tabService.readTab(SBY, tabQuery({ item_type: "FG", sortBy: "total_qty", sortOrder: "desc" }), ALL);

        expect(result.items.map((row) => row.sku)).toEqual([`${P}KTB-OTB`, `${P}GOR-30`, `${P}ABC-10`]);
    });

    test("search matches the SKU of the item", async () => {
        const result = await tabService.readTab(SBY, tabQuery({ search: "GOR" }), ALL);

        expect(result.items.map((row) => row.sku)).toEqual([`${P}GOR-30`]);
    });

    test("D09: the statement count does not depend on the number of rows, one row or 25", async () => {
        const measure = async (take: string): Promise<{ statements: number; rows: number }> => {
            let statements = 0;
            const counted = countingTx(prisma, () => { statements += 1; });
            const result = await tabService.readTab(BULK, tabQuery({ take }), ALL, counted);
            return { statements, rows: result.items.length };
        };

        const one = await measure("1");
        const many = await measure("25");

        expect(one.rows).toBe(1);
        expect(many.rows).toBe(25);
        expect(one.statements).toBeGreaterThan(0);
        expect(many.statements).toBe(one.statements);
    });

    test("A05: the Warehouse lookup runs on the client it is given, not on the module client", async () => {
        // The given client refuses the Warehouse lookup. Only a lookup on the module client would answer.
        const refused = new Error("the Warehouse lookup ran on the module client");
        const client = { warehouse: { findFirst: () => Promise.reject(refused) } } as unknown as Parameters<typeof tabService.readTab>[3];

        await expect(tabService.readTab(SBY, tabQuery(), ALL, client)).rejects.toBe(refused);
    });
});
