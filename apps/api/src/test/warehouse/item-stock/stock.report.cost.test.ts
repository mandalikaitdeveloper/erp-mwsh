import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import type { ResponseTableReportDTO } from "@erp/shared/report/report.schema";
import prisma from "../../../config/prisma.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import type { ItemStockSnapshotClient } from "../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import { cleanupItemStock, monthKey, newScaleWarehouses, seedScaleItems, type ScaleWarehouses } from "./stock.fixture.js";

// Code review r1, S3-F1 (D09, S22, L389, L392): a report computes its rows in a fixed number of set-based statements
// over the filtered item set, one at a time on the one transaction client. The statement count must not grow with the
// row count, and the cost of a large report is measured here. REPORT_SCALE_ITEMS sets the size of the timing run.

const C = "irc-";
const M0 = monthKey(0);
const SCALE_ITEMS = Number(process.env.REPORT_SCALE_ITEMS ?? 5_000);

type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };
type TxCallback = (tx: Prisma.TransactionClient) => Promise<unknown>;

// Counts every statement of the read and the most statements that were in flight at one time on the transaction client.
const countedClient = (seen: { statements: number; inFlight: number }): ItemStockSnapshotClient => ({
    $transaction: (async (callback: TxCallback, options: unknown) =>
        prisma.$transaction(async (tx) => {
            let running = 0;
            const wrapped = new Proxy(tx, {
                get(target, key) {
                    const value: unknown = Reflect.get(target, key, target);
                    if (typeof value !== "function") return value;
                    if (key !== "$queryRaw" && key !== "$executeRaw") return value.bind(target);
                    return (...args: unknown[]) => {
                        seen.statements += 1;
                        running += 1;
                        seen.inFlight = Math.max(seen.inFlight, running);
                        // Resolving the lazy Prisma promise here starts the statement now, so overlap shows.
                        return Promise.resolve(Reflect.apply(value, target, args)).finally(() => { running -= 1; });
                    };
                },
            });
            return callback(wrapped);
        }, options as TxOptions)) as ItemStockSnapshotClient["$transaction"],
});

const measure = async (run: (db: ItemStockSnapshotClient) => Promise<ResponseTableReportDTO>) => {
    const seen = { statements: 0, inFlight: 0 };
    const report = await run(countedClient(seen));
    return { ...seen, report };
};

describe("report statement count does not grow with the rows (D09, S22)", () => {
    let warehouses: ScaleWarehouses;

    beforeAll(async () => {
        await cleanupItemStock(C);
        warehouses = await newScaleWarehouses(C);
        await seedScaleItems(C, "small", 3, warehouses);
        // 1,500 rows pass the 1,000 ids of the old chunk size, so a chunked reader runs a second chunk here.
        await seedScaleItems(C, "big", 1_500, warehouses);
    }, 120_000);

    afterAll(() => cleanupItemStock(C));

    test("the Daftar report runs the same statements for 3 items and 1,500 items, one at a time", async () => {
        const small = await measure((db) => stockService.reportDaftar("FG", { query: { search: `${C}small-` } }, db));
        // The row checks below read the rows in SKU order, so the request asks for it (the default is group, decision k).
        const big = await measure((db) => stockService.reportDaftar("FG", { query: { search: `${C}big-`, sortBy: "sku" } }, db));

        expect(small.report.total).toBe(3);
        expect(big.report.total).toBe(1_500);
        expect(big.statements).toBe(small.statements);
        expect(big.inFlight).toBe(1);
        expect(small.inFlight).toBe(1);
        // The first, a middle, and the last row hold the balances of both Warehouses (the chunk boundary is row 1,000).
        const [first, middle, last] = [big.report.rows[0], big.report.rows[1_000], big.report.rows[1_499]];
        for (const row of [first, middle, last]) {
            expect(row).toMatchObject({ good_qty: 14, total_qty: 14, [`location_${C}gfg-a`]: 10, [`location_${C}gfg-b`]: 4 });
        }
        expect(first!.sku).toBe(`${C}big-000001`);
        expect(last!.sku).toBe(`${C}big-001500`);
    });

    test("the Ringkasan report runs the same statements for 3 items and 1,500 items, one at a time", async () => {
        const range = { period_month: M0, period_month_to: M0 };
        const small = await measure((db) => stockService.reportRingkasan("FG", { query: { search: `${C}small-`, ...range } }, db));
        const big = await measure((db) => stockService.reportRingkasan("FG", { query: { search: `${C}big-`, ...range } }, db));

        expect(small.report.total).toBe(3);
        expect(big.report.total).toBe(1_500);
        expect(big.statements).toBe(small.statements);
        expect(big.inFlight).toBe(1);
        expect(small.inFlight).toBe(1);
        for (const row of [big.report.rows[0], big.report.rows[1_000], big.report.rows[1_499]]) {
            expect(row).toMatchObject({ opening: 6, in: 8, out: 0, closing: 14, available: 14 });
        }
    });

    test("the Ringkasan report of a past range runs the same statements for 3 items and 1,500 items", async () => {
        const range = { period_month: monthKey(-1), period_month_to: monthKey(-1) };
        const small = await measure((db) => stockService.reportRingkasan("FG", { query: { search: `${C}small-`, ...range } }, db));
        const big = await measure((db) => stockService.reportRingkasan("FG", { query: { search: `${C}big-`, ...range } }, db));

        expect(big.statements).toBe(small.statements);
        expect(big.report.rows[1_200]).toMatchObject({ opening: 0, in: 6, out: 0, closing: 6, available: null });
    });
});

describe("report time at a large size (S22, L392)", () => {
    const S = "irz-";

    beforeAll(async () => {
        await cleanupItemStock(S);
        await seedScaleItems(S, "item", SCALE_ITEMS, await newScaleWarehouses(S));
    }, 600_000);

    afterAll(() => cleanupItemStock(S));

    test(`a Ringkasan report and a Daftar report of ${SCALE_ITEMS} items with movements finish within the report budget`, async () => {
        const timed = async <T>(run: () => Promise<T>): Promise<{ value: T; ms: number }> => {
            const start = performance.now();
            const value = await run();
            return { value, ms: Math.round(performance.now() - start) };
        };
        const ringkasan = await timed(() => stockService.reportRingkasan("FG", { query: { search: `${S}item-`, period_month: M0, period_month_to: M0 } }));
        const daftar = await timed(() => stockService.reportDaftar("FG", { query: { search: `${S}item-` } }));

        console.log(`REPORT TIMING items=${SCALE_ITEMS} movements=${SCALE_ITEMS * 3} ringkasan_ms=${ringkasan.ms} daftar_ms=${daftar.ms}`);
        expect(ringkasan.value.total).toBe(SCALE_ITEMS);
        expect(daftar.value.total).toBe(SCALE_ITEMS);
        expect(ringkasan.value.rows[SCALE_ITEMS - 1]).toMatchObject({ opening: 6, in: 8, out: 0, closing: 14, available: 14 });
        expect(daftar.value.rows[SCALE_ITEMS - 1]).toMatchObject({ good_qty: 14, total_qty: 14 });
        // The report transaction budget is 40 s per statement and 45 s in all (REPORT_TX_TIMEOUT_MS).
        expect(ringkasan.ms).toBeLessThan(40_000);
        expect(daftar.ms).toBeLessThan(40_000);
    }, 180_000);
});
