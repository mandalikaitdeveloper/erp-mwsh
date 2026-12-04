import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import { QueryItemStockSchema, QueryItemStockSummarySchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { QueryItemStockTabSchema } from "@erp/shared/warehouse/item-stock/tab/tab.schema";
import prisma from "../../../config/prisma.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import type { ItemStockSnapshotClient } from "../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import * as tabService from "../../../modules/application/warehouse/item-stock/tab/tab.service.js";
import type { WarehouseScope } from "../../../modules/application/warehouse/warehouse.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "./stock.fixture.js";

// Row order of the item stock lists (S7c1 decision k, BR55): `group` orders the ROWS like the Forecast FG list
// (`forecast.read.shared.ts` groupedOrder). FG: item name A-Z (case-insensitive), then the Forecast category rank, then
// size descending, then parfum before ext, then SKU. RM: category name A-Z, then item name, then SKU. `group` is the
// default of the Daftar, the Detail Gudang tab, the Ringkasan, and the Daftar report. The SKU and name sorts stay.

const P = "isg-";
const FG_WAREHOUSE = `${P}gfg-grp`;
const ALL: WarehouseScope = { all: true };
const sku = (code: string) => `${P}${code}`;

// FG fixture: three groups. The SKUs are not in the group order, so a SKU sort and a name sort give other orders.
// Category rank (Forecast): Ext or Parfum with size 2 → 2, Atomizer → 3, size 15 → 4, other → 5, Display or Tester → 6,
// Ext or Parfum with another size → 1. "Parfum" sorts before "Ext" inside one rank and size.
const FG_ROWS: Array<{ code: string; name: string; category: string; size: number }> = [
    { code: "A01", name: `${P}Alpha`, category: "Ext", size: 30 },
    { code: "A02", name: `${P}Alpha`, category: "Parfum", size: 30 },
    { code: "A03", name: `${P}Alpha`, category: "Parfum", size: 50 },
    { code: "A04", name: `${P}Alpha`, category: "Ext", size: 2 },
    { code: "A05", name: `${P}Alpha`, category: "Atomizer", size: 10 },
    { code: "A06", name: `${P}Alpha`, category: "Parfum", size: 15 },
    { code: "A07", name: `${P}Alpha`, category: "Botol", size: 30 },
    { code: "A08", name: `${P}Alpha`, category: "Display", size: 30 },
    // The same name in another letter case is the same group (case-insensitive).
    { code: "B01", name: `${P}Beta`, category: "Ext", size: 30 },
    { code: "B02", name: `${P}beta`, category: "Parfum", size: 30 },
    // The first SKU, the last name.
    { code: "A00", name: `${P}Zulu`, category: "Ext", size: 30 },
];
const ALPHA = ["A03", "A02", "A01", "A04", "A05", "A06", "A07", "A08"];
const BETA = ["B02", "B01"];
const ZULU = ["A00"];

// RM fixture: category A-Z first, then name A-Z (case-insensitive), then SKU. The SKUs are not in that order.
const RM_ROWS: Array<{ code: string; name: string; category: string }> = [
    { code: "R1", name: `${P}Zinc`, category: `${P}Kat B` },
    { code: "R2", name: `${P}Yeast`, category: `${P}Kat A` },
    { code: "R3", name: `${P}Apple`, category: `${P}Kat A` },
    { code: "R4", name: `${P}apple`, category: `${P}Kat B` },
    { code: "R0", name: `${P}Apple`, category: `${P}Kat A` },
];
const RM_ORDER = ["R0", "R3", "R2", "R4", "R1"];

const skus = (rows: Array<{ sku: string }>): string[] => rows.map((row) => row.sku);
const inOrder = (codes: string[]): string[] => codes.map(sku);

describe("item stock row order group (S7c1 decision k)", () => {
    let warehouseId = "";

    beforeAll(async () => {
        await cleanupItemStock(P);
        warehouseId = await newWarehouse({ slug: FG_WAREHOUSE, name: `${P}Gudang`, types: ["FINISH_GOODS", "RAW_MATERIAL"] });
        const lines: Array<{ itemId: string; itemType: "FG" | "RM"; delta: number }> = [];
        for (const row of FG_ROWS) {
            lines.push({ itemId: await newItem("FG", sku(row.code), row.name, { category: row.category, size: row.size }), itemType: "FG", delta: 1 });
        }
        for (const row of RM_ROWS) {
            lines.push({ itemId: await newItem("RM", sku(row.code), row.name, { category: row.category }), itemType: "RM", delta: 1 });
        }
        await postStock(warehouseId, lines);
    });

    afterAll(async () => {
        await cleanupItemStock(P);
    });

    describe("Daftar", () => {
        test("FG: no sortBy groups the rows by name, then Forecast category rank, size descending, parfum before ext", async () => {
            const result = await stockService.list("FG", QueryItemStockSchema.parse({ search: P, take: "100" }));

            expect(skus(result.items)).toEqual(inOrder([...ALPHA, ...BETA, ...ZULU]));
        });

        test("FG: sortOrder desc flips the group key only; the order inside a group stays", async () => {
            const result = await stockService.list("FG", QueryItemStockSchema.parse({ search: P, take: "100", sortOrder: "desc" }));

            expect(skus(result.items)).toEqual(inOrder([...ZULU, ...BETA, ...ALPHA]));
        });

        test("RM: rows go by category, then name, then SKU", async () => {
            const result = await stockService.list("RM", QueryItemStockSchema.parse({ search: P, take: "100" }));

            expect(skus(result.items)).toEqual(inOrder(RM_ORDER));
        });

        test("the SKU sort stays: sortBy sku orders by SKU", async () => {
            const result = await stockService.list("FG", QueryItemStockSchema.parse({ search: P, take: "100", sortBy: "sku" }));

            expect(skus(result.items)).toEqual(skus(result.items).slice().sort());
            expect(result.items[0]?.sku).toBe(sku("A00"));
        });

        test("a page cut keeps the group order across pages", async () => {
            const first = await stockService.list("FG", QueryItemStockSchema.parse({ search: P, take: "4", page: "1" }));
            const second = await stockService.list("FG", QueryItemStockSchema.parse({ search: P, take: "4", page: "2" }));

            expect(skus([...first.items, ...second.items])).toEqual(inOrder([...ALPHA, ...BETA, ...ZULU]).slice(0, 8));
        });

        test("D09: sortBy group runs the same number of statements as sortBy sku, for 1 row and for many rows", async () => {
            const statementsOf = async (search: string, sortBy: "group" | "sku"): Promise<number> => {
                let statements = 0;
                const counted: ItemStockSnapshotClient = {
                    $transaction: ((callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) =>
                        prisma.$transaction((tx) => callback(countingTx(tx, () => { statements += 1; })), options as { maxWait?: number })) as ItemStockSnapshotClient["$transaction"],
                };
                await stockService.list("FG", QueryItemStockSchema.parse({ search, take: "100", sortBy }), counted);
                return statements;
            };

            const byGroup = await statementsOf(P, "group");
            const bySku = await statementsOf(P, "sku");
            const oneRow = await statementsOf(sku("A00"), "group");

            expect(byGroup).toBeGreaterThan(0);
            expect(byGroup).toBe(bySku);
            expect(oneRow).toBe(byGroup);
        });
    });

    describe("Daftar report", () => {
        test("FG: the report rows keep the list order, by default and with sortOrder desc", async () => {
            const table = await stockService.reportDaftar("FG", { query: { search: P }, columns: ["sku"] });
            const flipped = await stockService.reportDaftar("FG", { query: { search: P, sortOrder: "desc" }, columns: ["sku"] });

            expect(table.rows.map((row) => row.sku)).toEqual(inOrder([...ALPHA, ...BETA, ...ZULU]));
            expect(flipped.rows.map((row) => row.sku)).toEqual(inOrder([...ZULU, ...BETA, ...ALPHA]));
        });

        test("RM: the report rows keep the list order", async () => {
            const table = await stockService.reportDaftar("RM", { query: { search: P }, columns: ["sku"] });

            expect(table.rows.map((row) => row.sku)).toEqual(inOrder(RM_ORDER));
        });

        test("D09: the report runs the same number of statements for sortBy group and sortBy sku", async () => {
            const statementsOf = async (sortBy: "group" | "sku"): Promise<number> => {
                let statements = 0;
                const counted: ItemStockSnapshotClient = {
                    $transaction: ((callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) =>
                        prisma.$transaction((tx) => callback(countingTx(tx, () => { statements += 1; })), options as { maxWait?: number })) as ItemStockSnapshotClient["$transaction"],
                };
                await stockService.reportDaftar("FG", { query: { search: P, sortBy }, columns: ["sku"] }, counted);
                return statements;
            };

            expect(await statementsOf("group")).toBe(await statementsOf("sku"));
        });
    });

    describe("Ringkasan and its report", () => {
        test("FG: no sortBy groups the rows like the Daftar", async () => {
            const result = await stockService.summary("FG", QueryItemStockSummarySchema.parse({ search: P, take: "100" }));

            expect(skus(result.items)).toEqual(inOrder([...ALPHA, ...BETA, ...ZULU]));
        });

        test("RM: rows go by category, then name, then SKU, and sortOrder desc flips the category", async () => {
            const result = await stockService.summary("RM", QueryItemStockSummarySchema.parse({ search: P, take: "100" }));
            const flipped = await stockService.summary("RM", QueryItemStockSummarySchema.parse({ search: P, take: "100", sortOrder: "desc" }));

            expect(skus(result.items)).toEqual(inOrder(RM_ORDER));
            expect(skus(flipped.items)).toEqual(inOrder(["R4", "R1", "R0", "R3", "R2"]));
        });

        test("the Ringkasan report rows keep the list order", async () => {
            const table = await stockService.reportRingkasan("FG", { query: { search: P }, columns: ["sku"] });

            expect(table.rows.map((row) => row.sku)).toEqual(inOrder([...ALPHA, ...BETA, ...ZULU]));
        });
    });

    describe("Detail Gudang tab", () => {
        test("FG: no sortBy groups the rows like the Daftar", async () => {
            const result = await tabService.readTab(
                FG_WAREHOUSE,
                QueryItemStockTabSchema.parse({ search: P, item_type: "FG", take: "100" }),
                ALL,
            );

            expect(skus(result.items)).toEqual(inOrder([...ALPHA, ...BETA, ...ZULU]));
        });

        test("RM: rows go by category, then name, then SKU", async () => {
            const result = await tabService.readTab(
                FG_WAREHOUSE,
                QueryItemStockTabSchema.parse({ search: P, item_type: "RM", take: "100" }),
                ALL,
            );

            expect(skus(result.items)).toEqual(inOrder(RM_ORDER));
        });

        test("both types without item_type: FG rows first, then RM rows, each in its group order", async () => {
            const result = await tabService.readTab(FG_WAREHOUSE, QueryItemStockTabSchema.parse({ search: P, take: "100" }), ALL);

            expect(skus(result.items)).toEqual(inOrder([...ALPHA, ...BETA, ...ZULU, ...RM_ORDER]));
        });

        test("the SKU sort stays", async () => {
            const result = await tabService.readTab(
                FG_WAREHOUSE,
                QueryItemStockTabSchema.parse({ search: P, item_type: "FG", take: "100", sortBy: "sku" }),
                ALL,
            );

            expect(result.items[0]?.sku).toBe(sku("A00"));
        });

        test("D09: sortBy group runs the same number of statements as sortBy sku", async () => {
            const statementsOf = async (sortBy: "group" | "sku"): Promise<number> => {
                let statements = 0;
                const counted = {
                    $transaction: ((callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) =>
                        prisma.$transaction((tx) => callback(countingTx(tx, () => { statements += 1; })), options as { maxWait?: number })),
                } as Parameters<typeof tabService.readTab>[3];
                await tabService.readTab(FG_WAREHOUSE, QueryItemStockTabSchema.parse({ search: P, take: "100", sortBy }), ALL, counted);
                return statements;
            };

            expect(await statementsOf("group")).toBe(await statementsOf("sku"));
        });
    });
});
