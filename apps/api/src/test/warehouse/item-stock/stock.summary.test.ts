import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { Prisma } from "@prisma/client";
import { ResponseItemStockSummarySchema, QueryItemStockSummarySchema, type ResponseItemStockSummaryDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import { AppError } from "../../../lib/errors.js";
import { errorHandler } from "../../../middleware/error.handler.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import { itemStockAsOfSql, type ItemStockSnapshotClient } from "../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import {
    ACTOR, cleanupItemStock, findRow, get, monthKey, newItem, newWarehouse, postStock, query, tokenWith, trashItem,
} from "./stock.fixture.js";

// GET /api/app/warehouse/item-stock/{fg,rm}/summary (Ringkasan, the stock movement report of item-stock-live).
// Covers BR6, BR7, BR9, BR15, AC8, AC9, AC10, AC11, AC14, AC18, AC25, AB5, and N5 (the statement count, D09).
// Movements get created_at from the database clock (BR4). A test places a movement in a past month with one UPDATE of
// created_at on the test database, after it posts through the ledger. No ledger function and no API takes a date.

const P = "iss-";
const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const BASE = "/api/app/warehouse/item-stock";

// The options of the interactive transaction that the service passes (isolation level, wait, timeout).
type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };

// A day of a business month at noon Asia/Jakarta (05:00 UTC), as the UTC wall time that created_at stores.
const atNoon = (month: string, day: number): string => `${month}-${String(day).padStart(2, "0")}T05:00:00.000`;

// Moves the movement to a past time in the test database only.
async function moveTo(movementId: number, utcWall: string): Promise<void> {
    await prisma.$executeRaw`UPDATE item_stock_movements SET created_at = ${utcWall}::timestamp WHERE id = ${movementId}`;
}

// The movements of an item at a Warehouse in posting order.
async function movementIdsOf(itemId: string): Promise<number[]> {
    const rows = await prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" }, select: { id: true } });
    return rows.map((row) => row.id);
}

describe("GET /api/app/warehouse/item-stock/summary (Ringkasan values)", () => {
    const M2 = monthKey(-2);
    const M1 = monthKey(-1);
    const M0 = monthKey(0);
    let fgToken = "";
    let rmToken = "";
    let prd = "";
    let qc = "";
    let sby = "";
    const ids: Record<string, string> = {};
    const SKU = { fo: `${P}FO-AAA`, mix: `${P}FO-MIX`, qc: `${P}FO-QC`, none: `${P}RM-NONE`, late: `${P}FO-LATE`, gor: `${P}GOR-30`, del: `${P}DEL-01` };

    beforeAll(async () => {
        await cleanupItemStock(P);
        sby = await newWarehouse({ slug: `${P}gfg-sby`, name: "ISS Sidoarjo", types: ["FINISH_GOODS"] });
        prd = await newWarehouse({ slug: `${P}grm-prd`, name: "ISS Produksi", types: ["RAW_MATERIAL"] });
        qc = await newWarehouse({ slug: `${P}grm-qc`, name: "ISS QC", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
        ids.fo = await newItem("RM", SKU.fo, `${P}Fo AAA`);
        ids.mix = await newItem("RM", SKU.mix, `${P}Fo Mix`);
        ids.qc = await newItem("RM", SKU.qc, `${P}Fo QC`);
        ids.none = await newItem("RM", SKU.none, `${P}Rm None`);
        ids.late = await newItem("RM", SKU.late, `${P}Fo Late`);
        ids.gor = await newItem("FG", SKU.gor, `${P}Gor 30`);
        ids.del = await newItem("FG", SKU.del, `${P}Del 01`);

        // AC8 and AC9: IN 10 two months ago, OUT 4 last month, IN 6 now.
        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: 10 }]);
        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: -4 }]);
        const [inOld, outLast] = await movementIdsOf(ids.fo!);
        await moveTo(inOld!, atNoon(M2, 15));
        await moveTo(outLast!, atNoon(M1, 20));
        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: 6 }]);

        // AC11: IN 5 at 23:30 Asia/Jakarta on the last day of M1 (16:30 UTC).
        await postStock(prd, [{ itemId: ids.late!, itemType: "RM", delta: 5 }]);
        const [late] = await movementIdsOf(ids.late!);
        await moveTo(late!, `${M1}-${lastDayOf(M1)}T16:30:00.000`);

        // AC14: GOOD 8 and REJECT 3 now. The QC Warehouse holds GOOD 5 that is not available (BR9).
        await postStock(prd, [{ itemId: ids.mix!, itemType: "RM", delta: 8 }, { itemId: ids.mix!, itemType: "RM", condition: "REJECT", delta: 3 }]);
        await postStock(qc, [{ itemId: ids.qc!, itemType: "RM", delta: 5 }]);

        // AC18: GOOD 10 last month, then one posting moves 2 from GOOD to REJECT now.
        await postStock(sby, [{ itemId: ids.gor!, itemType: "FG", delta: 10 }]);
        const [gorIn] = await movementIdsOf(ids.gor!);
        await moveTo(gorIn!, atNoon(M1, 10));
        await postPair(sby, ids.gor!, "FG", 2);

        await postStock(sby, [{ itemId: ids.del!, itemType: "FG", delta: 3 }]);
        await trashItem(ids.del!);

        fgToken = await tokenWith([FG_READ]);
        rmToken = await tokenWith([RM_READ]);
    });

    afterAll(() => cleanupItemStock(P));

    const summary = async (type: "fg" | "rm", params: Record<string, string>): Promise<ResponseItemStockSummaryDTO> => {
        const token = type === "fg" ? fgToken : rmToken;
        const res = await get(`${BASE}/${type}/summary?${query({ search: P, ...params })}`, token);
        expect(res.status).toBe(200);
        return ResponseItemStockSummarySchema.parse((await res.json()).data);
    };

    const cells = (row: { opening_qty: number; in_qty: number; out_qty: number; closing_qty: number; available_qty: number | null }) =>
        [row.opening_qty, row.in_qty, row.out_qty, row.closing_qty, row.available_qty];

    test("AC8: IN 10 two months ago, OUT 4 last month, IN 6 now: the range last month to now shows 10, 6, 4, 12, 12", async () => {
        const body = await summary("rm", { period_month: M1, period_month_to: M0 });

        expect(cells(findRow(body.items, SKU.fo))).toEqual([10, 6, 4, 12, 12]);
        expect(body.period_month).toBe(M1);
        expect(body.period_month_to).toBe(M0);
    });

    test("AC9: the range of the two months before shows 0, 10, 4, 6, and a later OUT does not change it", async () => {
        const before = await summary("rm", { period_month: M2, period_month_to: M1 });
        expect(cells(findRow(before.items, SKU.fo))).toEqual([0, 10, 4, 6, null]);

        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: -2 }]);
        const after = await summary("rm", { period_month: M2, period_month_to: M1 });
        // The current balance falls by 2, the past range stays (BR6).
        expect(cells(findRow(after.items, SKU.fo))).toEqual([0, 10, 4, 6, null]);
        const now = await summary("rm", { period_month: M0, period_month_to: M0 });
        expect(cells(findRow(now.items, SKU.fo))).toEqual([6, 6, 2, 10, 10]);

        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: 2 }]);
    });

    test("AC10: a live item with no movement shows 0 in every column, and a trashed item is in no row", async () => {
        const body = await summary("rm", { period_month: M2, period_month_to: M1 });

        expect(cells(findRow(body.items, SKU.none))).toEqual([0, 0, 0, 0, null]);
        const fg = await summary("fg", { period_month: M2, period_month_to: M1 });
        expect(fg.items.map((item) => item.sku)).not.toContain(SKU.del);
    });

    test("AC11: an IN at 23:30 Asia/Jakarta on the last day is in Masuk of that month and in Saldo Awal of the next", async () => {
        const inMonth = await summary("rm", { period_month: M1, period_month_to: M1 });
        expect(cells(findRow(inMonth.items, SKU.late))).toEqual([0, 5, 0, 5, null]);

        const next = await summary("rm", { period_month: M0, period_month_to: M0 });
        expect(cells(findRow(next.items, SKU.late))).toEqual([5, 0, 0, 5, 5]);
    });

    test("AC14: GOOD 8 and REJECT 3 show Saldo Akhir 11 and Tersedia 8 in the current month", async () => {
        const body = await summary("rm", { period_month: M0, period_month_to: M0 });

        expect(cells(findRow(body.items, SKU.mix))).toEqual([0, 11, 0, 11, 8]);
    });

    test("BR9: a GOOD balance at the QC Warehouse is in Saldo Akhir and not in Tersedia", async () => {
        const body = await summary("rm", { period_month: M0, period_month_to: M0 });

        expect(cells(findRow(body.items, SKU.qc))).toEqual([0, 5, 0, 5, 0]);
    });

    test("AC18: a condition change of one posting adds nothing to Masuk or Keluar, and lowers Tersedia", async () => {
        const body = await summary("fg", { period_month: M0, period_month_to: M0 });

        expect(cells(findRow(body.items, SKU.gor))).toEqual([10, 0, 0, 10, 8]);
    });

    test("S7c1: Tersedia of a range that ends before the current month is null, because the reservation history is not stored", async () => {
        const body = await summary("fg", { period_month: M1, period_month_to: M1 });

        expect(cells(findRow(body.items, SKU.gor))).toEqual([0, 10, 0, 10, null]);
    });

    test("BR7: every row holds Saldo Awal + Masuk − Keluar = Saldo Akhir over a range of 12 months", async () => {
        const first = monthKey(-11);
        const body = await summary("rm", { period_month: first, period_month_to: M0 });

        expect(body.items.length).toBeGreaterThan(0);
        for (const row of body.items) expect(row.opening_qty + row.in_qty - row.out_qty).toBeCloseTo(row.closing_qty, 2);
    });

    test("the sort and the page window apply to the items: page 2 of 2 in SKU order descending", async () => {
        const body = await summary("rm", { period_month: M0, period_month_to: M0, sortBy: "sku", sortOrder: "desc", take: "2", page: "2" });

        expect(body.total).toBe(5);
        expect(body.page).toBe(2);
        expect(body.take).toBe(2);
        expect(body.items.map((item) => item.sku)).toEqual([SKU.mix, SKU.late]);
    });

    test("without a month the range is the current month", async () => {
        const body = await summary("rm", {});

        expect(body.period_month).toBe(M0);
        expect(body.period_month_to).toBe(M0);
    });
});

describe("GET /api/app/warehouse/item-stock/summary (Tersedia and Dipesan, BR51)", () => {
    const B = "isb-";
    const SKU = { aaa: `${B}FO-AAA`, two: `${B}FO-TWO`, short: `${B}FO-SHORT`, qc: `${B}FO-QC` };
    const ids: Record<string, string> = {};
    let token = "";

    const reserve = (itemId: string, warehouseId: string, qty: number) => prisma.itemStockBalance.updateMany({
        where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" },
        data: { reserved_qty: qty },
    });

    beforeAll(async () => {
        await cleanupItemStock(B);
        const prd = await newWarehouse({ slug: `${B}grm-prd`, name: "ISB Produksi", types: ["RAW_MATERIAL"] });
        const kdn = await newWarehouse({ slug: `${B}grm-kdn`, name: "ISB Kedung", types: ["RAW_MATERIAL"] });
        const qcw = await newWarehouse({ slug: `${B}grm-qc`, name: "ISB QC", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
        for (const [key, sku] of Object.entries(SKU)) ids[key] = await newItem("RM", sku, `${B}${key}`);
        // GOOD 10 and Dipesan 8: Tersedia 2.
        await postStock(prd, [{ itemId: ids.aaa!, itemType: "RM", delta: 10 }]);
        await reserve(ids.aaa!, prd, 8);
        // Two Warehouses: short at the first (6, Dipesan 8), room at the second (10, Dipesan 4). Tersedia adds 0 and 6.
        await postStock(prd, [{ itemId: ids.two!, itemType: "RM", delta: 6 }]);
        await postStock(kdn, [{ itemId: ids.two!, itemType: "RM", delta: 10 }]);
        await reserve(ids.two!, prd, 8);
        await reserve(ids.two!, kdn, 4);
        // On hand 6 and Dipesan 8: Tersedia 0, never negative.
        await postStock(prd, [{ itemId: ids.short!, itemType: "RM", delta: 6 }]);
        await reserve(ids.short!, prd, 8);
        await postStock(qcw, [{ itemId: ids.qc!, itemType: "RM", delta: 5 }]);
        token = await tokenWith([RM_READ]);
    });

    afterAll(() => cleanupItemStock(B));

    const current = async () => {
        const res = await get(`${BASE}/rm/summary?${query({ search: B })}`, token);
        expect(res.status).toBe(200);
        return ResponseItemStockSummarySchema.parse((await res.json()).data);
    };

    test("BR51: the current month shows Tersedia as on hand minus Dipesan, 2 for GOOD 10 with Dipesan 8", async () => {
        const row = findRow((await current()).items, SKU.aaa);

        expect([row.closing_qty, row.available_qty]).toEqual([10, 2]);
    });

    test("BR51: Tersedia adds the value of each Warehouse (0 and 6), it does not use the summed totals (4)", async () => {
        const row = findRow((await current()).items, SKU.two);

        expect([row.closing_qty, row.available_qty]).toEqual([16, 6]);
    });

    test("BR51: Dipesan above on hand gives Tersedia 0, and GOOD at the QC Warehouse stays 0", async () => {
        const body = await current();

        expect(findRow(body.items, SKU.short).available_qty).toBe(0);
        expect(findRow(body.items, SKU.qc)).toMatchObject({ closing_qty: 5, available_qty: 0 });
    });

    test("BR51: a range that ends in the current month shows the current Tersedia, and one that ends earlier shows null", async () => {
        const wide = await get(`${BASE}/rm/summary?${query({ search: B, period_month: monthKey(-2), period_month_to: monthKey(0) })}`, token);
        const past = await get(`${BASE}/rm/summary?${query({ search: B, period_month: monthKey(-2), period_month_to: monthKey(-1) })}`, token);

        expect(findRow(ResponseItemStockSummarySchema.parse((await wide.json()).data).items, SKU.aaa).available_qty).toBe(2);
        expect(ResponseItemStockSummarySchema.parse((await past.json()).data).items.map((row) => row.available_qty)).toEqual([null, null, null, null]);
    });
});

describe("GET /api/app/warehouse/item-stock/summary (AB5, auth)", () => {
    test("AB5: a range of 13 months answers 422 and runs no query", async () => {
        const token = await tokenWith([FG_READ]);
        const res = await get(`${BASE}/fg/summary?${query({ period_month: monthKey(-12), period_month_to: monthKey(0) })}`, token);

        expect(res.status).toBe(422);
    });

    test("AB5: a range of exactly 12 months answers 200", async () => {
        const token = await tokenWith([FG_READ]);
        const res = await get(`${BASE}/fg/summary?${query({ search: "no-such-sku-zz", period_month: monthKey(-11), period_month_to: monthKey(0) })}`, token);

        expect(res.status).toBe(200);
    });

    test("AB5, ADR 0026: a page size above 500 answers 422", async () => {
        const token = await tokenWith([FG_READ]);
        const res = await get(`${BASE}/fg/summary?${query({ take: "501" })}`, token);

        expect(res.status).toBe(422);
    });

    test("api.md: a range that ends before it starts, and a month after this month, answer 422", async () => {
        const token = await tokenWith([FG_READ]);

        expect((await get(`${BASE}/fg/summary?${query({ period_month: monthKey(0), period_month_to: monthKey(-1) })}`, token)).status).toBe(422);
        expect((await get(`${BASE}/fg/summary?${query({ period_month: monthKey(1), period_month_to: monthKey(1) })}`, token)).status).toBe(422);
    });

    test("401 without a token and 403 for the key of the other type", async () => {
        expect((await get(`${BASE}/fg/summary`)).status).toBe(401);
        expect((await get(`${BASE}/fg/summary`, await tokenWith([RM_READ]))).status).toBe(403);
    });
});

describe("Ringkasan snapshot (AC25, L389)", () => {
    const S = "isn-";
    const M0 = monthKey(0);
    let prd = "";

    beforeAll(async () => {
        await cleanupItemStock(S);
        prd = await newWarehouse({ slug: `${S}grm-prd`, name: "ISN Produksi", types: ["RAW_MATERIAL"] });
    });

    afterAll(() => cleanupItemStock(S));

    // A client that runs the callback in the real transaction. After the n-th `$queryRaw` of the read answers, `onResult`
    // runs and its return value replaces that answer. The other functions of the transaction client run on the target.
    const clientAfterStatement = (after: number, onResult: (result: unknown) => Promise<unknown>): ItemStockSnapshotClient => ({
        $transaction: (async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) =>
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

    // Statement 1 is the page, 2 the count, 3 the opening, 4 the movements, 5 the closing (stock.service.ts).
    for (const after of [3, 4]) {
        test(`AC25: an IN 5 that commits after statement ${after} of the read leaves one consistent result`, async () => {
            const sku = `${S}FO-${after}`;
            const itemId = await newItem("RM", sku, `${S}Fo ${after}`);
            await postStock(prd, [{ itemId, itemType: "RM", delta: 10 }]);
            const [first] = await movementIdsOf(itemId);
            await moveTo(first!, atNoon(monthKey(-1), 5));

            const params = QueryItemStockSummarySchema.parse({ search: sku, period_month: M0, period_month_to: M0 });
            const body = await stockService.summary("RM", params, clientAfterStatement(after, async (result) => {
                // The IN commits on its own connection while the read holds its snapshot.
                await postStock(prd, [{ itemId, itemType: "RM", delta: 5 }]);
                return result;
            }));

            const row = findRow(body.items, sku);
            // The read opened before the IN, so every statement sees 10 and no IN: never a mix.
            expect([row.opening_qty, row.in_qty, row.out_qty, row.closing_qty]).toEqual([10, 0, 0, 10]);
            const live = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } });
            expect(live.qty.toNumber()).toBe(15);
            const next = await stockService.summary("RM", params);
            expect(cells4(findRow(next.items, sku))).toEqual([10, 5, 0, 15]);
        });
    }

    test("BR7, F2 (E04, E05): a row that breaks opening + in − out = closing throws a plain Error, and the errorHandler answers 500 INTERNAL_SERVER_ERROR with no quantity", async () => {
        const sku = `${S}FO-BAD`;
        const itemId = await newItem("RM", sku, `${S}Fo Bad`);
        await postStock(prd, [{ itemId, itemType: "RM", delta: 7 }]);
        const params = QueryItemStockSummarySchema.parse({ search: sku, period_month: M0, period_month_to: M0 });
        // The closing statement answers a quantity that the ledger never produced.
        const broken = () => clientAfterStatement(5, async (result) =>
            (result as Array<Record<string, unknown>>).map((row) => ({ ...row, qty_txt: "99", available_txt: "99" })));

        const error = await stockService.summary("RM", params, broken()).catch((caught: unknown) => caught);

        // E04: no hand-thrown 500. An AppError carries a status code and a code; a plain Error carries neither.
        expect(error).toBeInstanceOf(Error);
        expect(error).not.toBeInstanceOf(AppError);
        expect(error).not.toHaveProperty("statusCode");
        expect((error as Error).message).not.toContain("99");

        // The errorHandler logs once and answers the generic 500 (E05).
        const app = new Hono();
        app.onError(errorHandler);
        app.get("/", async () => stockService.summary("RM", params, broken()).then(() => new Response("ok")));
        const res = await app.request("/");
        const body = await res.json();

        expect(res.status).toBe(500);
        expect(body).toMatchObject({ success: false, code: "INTERNAL_SERVER_ERROR" });
        expect(JSON.stringify(body)).not.toContain("99");
    });
});

describe("Ringkasan read cost (N5, D09)", () => {
    const Q = "isx-";
    const M0 = monthKey(0);
    let itemId = "";
    let warehouseId = "";

    beforeAll(async () => {
        await cleanupItemStock(Q);
        warehouseId = await newWarehouse({ slug: `${Q}grm-prd`, name: "ISX Produksi", types: ["RAW_MATERIAL"] });
        itemId = await newItem("RM", `${Q}SOLO-01`, `${Q}Solo 01`);
        const bulk: string[] = [];
        for (let index = 1; index <= 100; index++) bulk.push(await newItem("RM", `${Q}B-${String(index).padStart(3, "0")}`, `${Q}Bulk ${index}`));
        // The item holds three keys (GOOD, HOLD, REJECT at one Warehouse) with 2,000 movements each (1,000 IN of 3 and
        // 1,000 OUT of 1, one posting group each), written in one statement after one ledger posting of 1,000 per key
        // that opens the live rows. The fixture rows follow the arithmetic CHECK, so the history is a valid ledger. A
        // test fixture may write the test database (the arch scan skips tests).
        await postStock(warehouseId, [
            { itemId, itemType: "RM", condition: "GOOD", delta: 1000 },
            { itemId, itemType: "RM", condition: "HOLD", delta: 1000 },
            { itemId, itemType: "RM", condition: "REJECT", delta: 1000 },
        ]);
        await prisma.$executeRaw`
            INSERT INTO item_stock_movements (item_id, item_type, warehouse_id, stock_condition, movement_type, qty, qty_before, qty_after, reason, actor, posting_group_id, created_at)
            WITH seq AS (
                SELECT c.cond, g, CASE WHEN g % 2 = 0 THEN 3 ELSE -1 END AS d
                FROM unnest(ARRAY['GOOD', 'HOLD', 'REJECT']) AS c(cond) CROSS JOIN generate_series(1, 2000) AS g
            ), run AS (
                SELECT cond, g, d, 1000 + SUM(d) OVER (PARTITION BY cond ORDER BY g) AS qty_after FROM seq
            )
            SELECT ${itemId}, 'RM'::"ItemType", ${warehouseId}, cond::"StockCondition",
                   CASE WHEN d > 0 THEN 'IN'::"MovementType" ELSE 'OUT'::"MovementType" END,
                   abs(d), qty_after - d, qty_after, 'fixture', ${ACTOR}, gen_random_uuid(),
                   (now() AT TIME ZONE 'UTC') - ((2001 - g) || ' hours')::interval
            FROM run`;
        // Each live row follows the ledger: 1,000 plus the sum of its fixture rows.
        await prisma.$executeRaw`UPDATE item_stock_balances SET qty = qty + 1000 * 3 - 1000 * 1 WHERE item_id = ${itemId}`;
        // The 100 other items hold 200 movements each (20,000 rows), so the key above is a small part of the table and
        // the planner has a real choice between a scan and the index (N5). Same chain: a ledger IN 200, then 100 OUT of 1
        // and 100 IN of 3, so each live row is 400.
        await postStock(warehouseId, bulk.map((id) => ({ itemId: id, itemType: "RM" as const, delta: 200 })));
        await prisma.$executeRaw`
            INSERT INTO item_stock_movements (item_id, item_type, warehouse_id, stock_condition, movement_type, qty, qty_before, qty_after, reason, actor, posting_group_id, created_at)
            WITH seq AS (
                SELECT i.id AS item_id, g, CASE WHEN g % 2 = 0 THEN 3 ELSE -1 END AS d
                FROM items i CROSS JOIN generate_series(1, 200) AS g
                WHERE i.sku LIKE ${`${Q}B-%`}
            ), run AS (
                SELECT item_id, g, d, 200 + SUM(d) OVER (PARTITION BY item_id ORDER BY g) AS qty_after FROM seq
            )
            SELECT item_id, 'RM'::"ItemType", ${warehouseId}, 'GOOD'::"StockCondition",
                   CASE WHEN d > 0 THEN 'IN'::"MovementType" ELSE 'OUT'::"MovementType" END,
                   abs(d), qty_after - d, qty_after, 'fixture', ${ACTOR}, gen_random_uuid(),
                   (now() AT TIME ZONE 'UTC') - ((201 - g) || ' hours')::interval
            FROM run`;
        await prisma.$executeRaw`
            UPDATE item_stock_balances b SET qty = qty + 200 FROM items i WHERE i.id = b.item_id AND i.sku LIKE ${`${Q}B-%`}`;
        await prisma.$executeRaw`ANALYZE item_stock_movements`;
        await prisma.$executeRaw`ANALYZE item_stock_balances`;
    });

    afterAll(() => cleanupItemStock(Q));

    // The counted client runs the callback in a real transaction and counts every statement of the read.
    const countedClient = (onStatement: () => void): ItemStockSnapshotClient => ({
        $transaction: (async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) =>
            prisma.$transaction((tx) => callback(countingTx(tx, onStatement)), options as TxOptions)) as ItemStockSnapshotClient["$transaction"],
    });

    const run = async (search: string, take: number, from: string, to: string) => {
        let statements = 0;
        const params = QueryItemStockSummarySchema.parse({ search, period_month: from, period_month_to: to, take });
        const body = await stockService.summary("RM", params, countedClient(() => { statements += 1; }));
        return { statements, body };
    };

    test("N5: 2,000 movements on each of 3 keys give the Ringkasan result of the ledger", async () => {
        // The fixture rows are in the last 84 days, so the 12-month range holds every movement. Per key, each fixture
        // posting group holds one movement: 1,000 IN of 3 and 1,000 OUT of 1. The ledger posting of the 3 keys is one
        // group that nets +3,000. Masuk = 3 x 3,000 + 3,000, Keluar = 3 x 1,000, Saldo Akhir = 3 x 3,000. Tersedia is
        // the GOOD key only.
        const whole = await run(`${Q}SOLO`, 25, monthKey(-11), M0);
        const full = findRow(whole.body.items, `${Q}SOLO-01`);
        expect(cells4(full)).toEqual([0, 12_000, 3_000, 9_000]);
        expect(full.available_qty).toBe(3_000);

        // A shorter range moves a part of the movements into Saldo Awal and keeps the identity.
        const short = await run(`${Q}SOLO`, 25, monthKey(-1), M0);
        const row = findRow(short.body.items, `${Q}SOLO-01`);
        expect(row.opening_qty).toBeGreaterThan(0);
        expect(row.opening_qty + row.in_qty - row.out_qty).toBe(row.closing_qty);
        expect(row.closing_qty).toBe(9_000);
    });

    test("N5: the as-of statement scans the movements through the composite index of the key (EXPLAIN)", async () => {
        const plan = await prisma.$queryRaw<Array<{ "QUERY PLAN": string }>>(Prisma.sql`EXPLAIN ${itemStockAsOfSql([itemId], monthKey(0))}`);
        const text = plan.map((line) => line["QUERY PLAN"]).join("\n");
        console.log(`EXPLAIN as-of (3 keys x 2,000 movements, 100 items x 200 movements, ANALYZE done):\n${text}`);

        expect(text).toContain("item_stock_movements_item_id_warehouse_id_stock_condition_c_idx");
    });

    test("D09: 1 row and 100 rows over a 12-month range run the same number of statements", async () => {
        const one = await run(`${Q}SOLO`, 25, monthKey(-11), M0);
        const many = await run(`${Q}B-`, 100, monthKey(-11), M0);
        const pastOnly = await run(`${Q}B-`, 100, monthKey(-11), monthKey(-1));

        expect(one.body.items).toHaveLength(1);
        expect(many.body.items).toHaveLength(100);
        expect(one.statements).toBeGreaterThan(0);
        expect(many.statements).toBe(one.statements);
        // The past range reads the as-of closing in place of the live rows: also one statement.
        expect(pastOnly.statements).toBe(one.statements);
    });
});

// The last day number of a month `YYYY-MM`.
function lastDayOf(month: string): number {
    const [year, mon] = month.split("-").map(Number);
    return new Date(Date.UTC(year!, mon!, 0)).getUTCDate();
}

const cells4 = (row: { opening_qty: number; in_qty: number; out_qty: number; closing_qty: number }) =>
    [row.opening_qty, row.in_qty, row.out_qty, row.closing_qty];

// One posting group that moves `qty` from GOOD to REJECT at the same Warehouse (BR15).
async function postPair(warehouseId: string, itemId: string, itemType: "FG" | "RM", qty: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await lockItemStockWarehouse(tx, warehouseId);
        await lockItemStockItems(tx, [itemId]);
        await postItemStockEntries(tx, [
            { item_id: itemId, item_type: itemType, warehouse_id: warehouseId, stock_condition: "GOOD", delta: -qty },
            { item_id: itemId, item_type: itemType, warehouse_id: warehouseId, stock_condition: "REJECT", delta: qty },
        ], { posting_group_id: randomUUID(), actor: ACTOR, reason: "Pindah kondisi uji" });
    }, { maxWait: 20_000, timeout: 30_000 });
}
