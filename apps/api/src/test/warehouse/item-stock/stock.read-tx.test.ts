import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryItemStockCardSchema, QueryItemStockSchema, QueryItemStockSummarySchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import { REPORT_TX_TIMEOUT_MS } from "../../../lib/table-report.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import type { ItemStockSnapshotClient } from "../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import { cleanupItemStock, findRow, monthKey, newItem, newWarehouse, postStock } from "./stock.fixture.js";

// Security review T11. F3 (S22, D09): every read transaction of the item stock sets a statement_timeout, so a slow
// statement stops in Postgres and does not hold a pooled connection. The page reads use 30 s. The two report
// transactions use 40 s, below REPORT_TX_TIMEOUT_MS (45 s) of the Prisma transaction. I3 (L389): the Daftar list runs
// its page, count, and balances in one RepeatableRead snapshot.

const P = "irt-";
const M0 = monthKey(0);

type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };
type TxCallback = (tx: Prisma.TransactionClient) => Promise<unknown>;

// Reads the setting inside the same transaction, after the callback ran. SHOW answers the value that SET LOCAL set.
const showTimeout = async (tx: Prisma.TransactionClient): Promise<string> => {
    const rows = await tx.$queryRaw<Array<{ statement_timeout: string }>>`SHOW statement_timeout`;
    return rows[0]!.statement_timeout;
};

const clientThatShows = (seen: string[]): ItemStockSnapshotClient => ({
    $transaction: (async (callback: TxCallback, options: unknown) =>
        prisma.$transaction(async (tx) => {
            const result = await callback(tx);
            seen.push(await showTimeout(tx));
            return result;
        }, options as TxOptions)) as ItemStockSnapshotClient["$transaction"],
});

// After the n-th `$queryRaw` of the read answers, `onResult` runs and its return value replaces that answer.
const clientAfterStatement = (after: number, onResult: (result: unknown) => Promise<unknown>): ItemStockSnapshotClient => ({
    $transaction: (async (callback: TxCallback, options: unknown) =>
        prisma.$transaction(async (tx) => {
            let done = 0;
            const wrapped = new Proxy(tx, {
                get(target, key) {
                    const value: unknown = Reflect.get(target, key, target);
                    if (typeof value !== "function") return value;
                    if (key !== "$queryRaw") return value.bind(target);
                    return async (...args: unknown[]) => {
                        const result = await Reflect.apply(value, target, args);
                        done += 1;
                        return done === after ? onResult(result) : result;
                    };
                },
            });
            return callback(wrapped);
        }, options as TxOptions)) as ItemStockSnapshotClient["$transaction"],
});

describe("read transactions set a statement_timeout (F3)", () => {
    let itemId = "";

    beforeAll(async () => {
        await cleanupItemStock(P);
        itemId = await newItem("RM", `${P}TO-01`, `${P}To 01`);
    });

    afterAll(() => cleanupItemStock(P));

    test("the Ringkasan transaction sets 30 s", async () => {
        const seen: string[] = [];

        await stockService.summary("RM", QueryItemStockSummarySchema.parse({ search: `${P}TO`, period_month: M0, period_month_to: M0 }), clientThatShows(seen));

        expect(seen).toEqual(["30s"]);
    });

    test("the Kartu Stok transaction sets 30 s", async () => {
        const seen: string[] = [];

        await stockService.card("RM", itemId, QueryItemStockCardSchema.parse({ period_month: M0, period_month_to: M0 }), clientThatShows(seen));

        expect(seen).toEqual(["30s"]);
    });

    test("the Daftar report and the Ringkasan report transactions set 40 s, below the Prisma timeout of 45 s", async () => {
        expect(REPORT_TX_TIMEOUT_MS).toBe(45_000);
        const seen: string[] = [];

        await stockService.reportDaftar("RM", { query: { search: `${P}no-such-sku` } }, clientThatShows(seen));
        await stockService.reportRingkasan("RM", { query: { search: `${P}no-such-sku`, period_month: M0, period_month_to: M0 } }, clientThatShows(seen));

        expect(seen).toEqual(["40s", "40s"]);
    });
});

describe("Daftar list reads in one snapshot (I3, L389)", () => {
    const L = "irl-";
    let warehouseId = "";

    beforeAll(async () => {
        await cleanupItemStock(L);
        warehouseId = await newWarehouse({ slug: `${L}grm-prd`, name: "IRL Produksi", types: ["RAW_MATERIAL"] });
    });

    afterAll(() => cleanupItemStock(L));

    test("an IN that commits after the page and the count is not in the balances of the same read", async () => {
        const sku = `${L}FO-01`;
        const id = await newItem("RM", sku, `${L}Fo 01`);
        await postStock(warehouseId, [{ itemId: id, itemType: "RM", delta: 10 }]);
        const params = QueryItemStockSchema.parse({ search: sku });

        // `$queryRaw` statements: 1 the page, 2 the count, 3 the balances.
        const body = await stockService.list("RM", params, clientAfterStatement(2, async (result) => {
            await postStock(warehouseId, [{ itemId: id, itemType: "RM", delta: 5 }]);
            return result;
        }));

        expect(findRow(body.items, sku).total_qty).toBe(10);
        expect(body.total).toBe(1);
        const next = await stockService.list("RM", params);
        expect(findRow(next.items, sku).total_qty).toBe(15);
    });

    test("the read runs the page, the count, and the balances: 3 statements, in one transaction", async () => {
        const sku = `${L}FO-02`;
        const id = await newItem("RM", sku, `${L}Fo 02`);
        await postStock(warehouseId, [{ itemId: id, itemType: "RM", delta: 1 }]);
        let transactions = 0;
        let statements = 0;
        const counted: ItemStockSnapshotClient = {
            $transaction: (async (callback: TxCallback, options: unknown) => {
                transactions += 1;
                expect((options as TxOptions).isolationLevel).toBe(Prisma.TransactionIsolationLevel.RepeatableRead);
                return prisma.$transaction(async (tx) => {
                    const wrapped = new Proxy(tx, {
                        get(target, key) {
                            const value: unknown = Reflect.get(target, key, target);
                            if (typeof value !== "function") return value;
                            if (key === "$queryRaw") statements += 1;
                            return value.bind(target);
                        },
                    });
                    return callback(wrapped);
                }, options as TxOptions);
            }) as ItemStockSnapshotClient["$transaction"],
        };

        await stockService.list("RM", QueryItemStockSchema.parse({ search: sku }), counted);

        expect(transactions).toBe(1);
        expect(statements).toBe(3);
    });
});
