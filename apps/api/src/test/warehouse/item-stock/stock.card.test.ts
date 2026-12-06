import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { QueryItemStockCardSchema, ResponseItemStockCardSchema, type ResponseItemStockCardDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import prisma from "../../../config/prisma.js";
import * as stockService from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import type { ItemStockSnapshotClient } from "../../../modules/application/warehouse/item-stock/stock/stock-read.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { ACTOR, cleanupItemStock, get, monthKey, newItem, newWarehouse, postStock, query, tokenWith, trashItem } from "./stock.fixture.js";

// GET /api/app/warehouse/item-stock/{fg,rm}/:itemId/card (Kartu Stok of item-stock-live).
// Covers BR16, BR17, BR18, AC19, AC20, AC21, AC22, AB4, AB5, and the statement count (D09, L389).
// Movements get created_at from the database clock (BR4). A test places a movement in a past month with one UPDATE of
// created_at on the test database, after it posts through the ledger. No ledger function and no API takes a date.

const P = "isc-";
const FG_READ = "warehouse:item-stock:fg:read";
const RM_READ = "warehouse:item-stock:rm:read";
const BASE = "/api/app/warehouse/item-stock";

type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; maxWait?: number; timeout?: number };

// A day of a business month at noon Asia/Jakarta (05:00 UTC), as the UTC wall time that created_at stores.
const atNoon = (month: string, day: number): string => `${month}-${String(day).padStart(2, "0")}T05:00:00.000`;

async function moveTo(movementId: number, utcWall: string): Promise<void> {
    await prisma.$executeRaw`UPDATE item_stock_movements SET created_at = ${utcWall}::timestamp WHERE id = ${movementId}`;
}

// The movement ids of an item in posting order.
async function movementIdsOf(itemId: string): Promise<number[]> {
    const rows = await prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" }, select: { id: true } });
    return rows.map((row) => row.id);
}

const cardPath = (type: "fg" | "rm", itemId: string, params: Record<string, string> = {}): string =>
    `${BASE}/${type}/${itemId}/card?${query(params)}`;

describe("GET /api/app/warehouse/item-stock/:itemId/card (Kartu Stok values)", () => {
    const M2 = monthKey(-2);
    const M1 = monthKey(-1);
    const M0 = monthKey(0);
    let fgToken = "";
    let rmToken = "";
    let scopedToken = "";
    let prd = "";
    let sby = "";
    let cbb = "";
    const ids: Record<string, string> = {};
    const SKU = {
        fo: `${P}FO-AAA`, none: `${P}RM-NONE`, late: `${P}FO-LATE`, ord: `${P}FO-ORD`, page: `${P}FO-PAGE`, rej: `${P}FO-REJ`,
        gor: `${P}GOR-30`, gorSby: `${P}GOR-SBY`, del: `${P}DEL-01`,
    };
    // The deltas of the 30 movements of the paged item, and its balance after each (AC21).
    const PAGE_DELTAS = Array.from({ length: 30 }, (_, index) => ((index + 1) % 3 === 0 ? -1 : 2));
    const PAGE_OPENING = 100;
    const PAGE_BALANCES = PAGE_DELTAS.reduce<number[]>((sums, delta) => [...sums, (sums.at(-1) ?? PAGE_OPENING) + delta], []);

    beforeAll(async () => {
        await cleanupItemStock(P);
        sby = await newWarehouse({ slug: `${P}gfg-sby`, name: "ISC Sidoarjo", types: ["FINISH_GOODS"] });
        cbb = await newWarehouse({ slug: `${P}gfg-cbb`, name: "ISC Cibubur", types: ["FINISH_GOODS"] });
        prd = await newWarehouse({ slug: `${P}grm-prd`, name: "ISC Produksi", types: ["RAW_MATERIAL"] });
        for (const [key, sku] of Object.entries({ fo: SKU.fo, none: SKU.none, late: SKU.late, ord: SKU.ord, page: SKU.page, rej: SKU.rej })) {
            ids[key] = await newItem("RM", sku, `${P}${key}`);
        }
        for (const [key, sku] of Object.entries({ gor: SKU.gor, gorSby: SKU.gorSby, del: SKU.del })) {
            ids[key] = await newItem("FG", sku, `${P}${key}`);
        }

        // AC8: IN 10 two months ago, OUT 4 last month, IN 6 now.
        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: 10 }]);
        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: -4 }]);
        const [inOld, outLast] = await movementIdsOf(ids.fo!);
        await moveTo(inOld!, atNoon(M2, 15));
        await moveTo(outLast!, atNoon(M1, 20));
        await postStock(prd, [{ itemId: ids.fo!, itemType: "RM", delta: 6 }]);

        // AC20: a balance row whose only movement is after the range of the test.
        await postStock(prd, [{ itemId: ids.late!, itemType: "RM", delta: 5 }]);

        // Two postings whose ids are in the reverse order of their times: the second posting happened first.
        await postStock(prd, [{ itemId: ids.ord!, itemType: "RM", delta: 5 }]);
        await postStock(prd, [{ itemId: ids.ord!, itemType: "RM", delta: 3 }]);
        const [firstId, secondId] = await movementIdsOf(ids.ord!);
        await moveTo(firstId!, atNoon(M1, 20));
        await moveTo(secondId!, atNoon(M1, 10));

        // AC21: opening 100 two months ago, then 30 movements this month.
        await postStock(prd, [{ itemId: ids.page!, itemType: "RM", delta: PAGE_OPENING }]);
        const [pageOpen] = await movementIdsOf(ids.page!);
        await moveTo(pageOpen!, atNoon(M2, 1));
        for (const delta of PAGE_DELTAS) await postStock(prd, [{ itemId: ids.page!, itemType: "RM", delta }]);

        // GOOD 8 and REJECT 3 at one Warehouse.
        await postStock(prd, [{ itemId: ids.rej!, itemType: "RM", delta: 8 }, { itemId: ids.rej!, itemType: "RM", condition: "REJECT", delta: 3 }]);

        // AC22: GOR-30 holds stock at gfg-sby and gfg-cbb. GOR-SBY has a balance row at gfg-cbb with qty 0 and stock at gfg-sby.
        await postStock(sby, [{ itemId: ids.gor!, itemType: "FG", delta: 7 }]);
        await postStock(cbb, [{ itemId: ids.gor!, itemType: "FG", delta: 2 }]);
        await postStock(cbb, [{ itemId: ids.gorSby!, itemType: "FG", delta: 3 }]);
        await postStock(cbb, [{ itemId: ids.gorSby!, itemType: "FG", delta: -3 }]);
        await postStock(sby, [{ itemId: ids.gorSby!, itemType: "FG", delta: 4 }]);

        await postStock(sby, [{ itemId: ids.del!, itemType: "FG", delta: 3 }]);
        await trashItem(ids.del!);

        fgToken = await tokenWith([FG_READ]);
        rmToken = await tokenWith([RM_READ]);
        scopedToken = await tokenWith([FG_READ, `warehouse:read:${P}gfg-sby`]);
    });

    afterAll(() => cleanupItemStock(P));

    const card = async (type: "fg" | "rm", itemId: string, params: Record<string, string>, token?: string): Promise<ResponseItemStockCardDTO> => {
        const res = await get(cardPath(type, itemId, params), token ?? (type === "fg" ? fgToken : rmToken));
        expect(res.status).toBe(200);
        return ResponseItemStockCardSchema.parse((await res.json()).data);
    };
    const rowsOf = (body: ResponseItemStockCardDTO) =>
        body.items.map((row) => [row.movement_type, row.in_qty, row.out_qty, row.balance_qty]);

    test("AC19: IN 10, OUT 4, IN 6 show Saldo awal 10, then Keluar 4 with Saldo 6, then Masuk 6 with Saldo 12", async () => {
        const body = await card("rm", ids.fo!, { location_slug: `${P}grm-prd`, period_month: M1, period_month_to: M0 });

        expect(body.summary).toEqual({ opening_qty: 10, in_qty: 6, out_qty: 4, closing_qty: 12 });
        expect(rowsOf(body)).toEqual([["OUT", 0, 4, 6], ["IN", 6, 0, 12]]);
        expect(body.items[0]!.created_at.toISOString()).toBe(`${atNoon(M1, 20)}Z`);
        expect(body.items[0]).toMatchObject({ reason: "Saldo awal uji", actor: ACTOR });
        expect(body.item).toEqual({ id: ids.fo!, sku: SKU.fo, name: `${P}fo` });
        expect(body.location).toEqual({ slug: `${P}grm-prd`, name: "ISC Produksi" });
        expect(body.locations).toEqual([{ slug: `${P}grm-prd`, name: "ISC Produksi" }]);
        expect([body.stock_condition, body.period_month, body.period_month_to, body.total, body.page, body.take]).toEqual(["GOOD", M1, M0, 2, 1, 25]);
    });

    test("BR16: the range of the month before shows only the OUT, with Saldo awal 10 from the earlier IN", async () => {
        const body = await card("rm", ids.fo!, { location_slug: `${P}grm-prd`, period_month: M1, period_month_to: M1 });

        expect(body.summary).toEqual({ opening_qty: 10, in_qty: 0, out_qty: 4, closing_qty: 6 });
        expect(rowsOf(body)).toEqual([["OUT", 0, 4, 6]]);
    });

    test("BR16: the rows are oldest first by posting time, and the balance follows that order, not qty_after", async () => {
        const body = await card("rm", ids.ord!, { period_month: M1, period_month_to: M0 });

        // The second posting (id 2) happened first: its qty_after is 8, and its running balance is 3.
        expect(rowsOf(body)).toEqual([["IN", 3, 0, 3], ["IN", 5, 0, 8]]);
    });

    test("BR16: the default Warehouse is the only Warehouse, and a request with no month shows the current month", async () => {
        const body = await card("rm", ids.fo!, {});

        expect(body.location?.slug).toBe(`${P}grm-prd`);
        expect([body.period_month, body.period_month_to]).toEqual([M0, M0]);
        expect(body.summary).toEqual({ opening_qty: 6, in_qty: 6, out_qty: 0, closing_qty: 12 });
        expect(rowsOf(body)).toEqual([["IN", 6, 0, 12]]);
    });

    test("AC20: a balance row with no movement in the range shows Saldo awal 0 and no row", async () => {
        const body = await card("rm", ids.late!, { location_slug: `${P}grm-prd`, period_month: M2, period_month_to: M2 });

        expect(body.summary).toEqual({ opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 });
        expect(body.items).toEqual([]);
        expect(body.total).toBe(0);
        expect(body.location?.slug).toBe(`${P}grm-prd`);
    });

    test("AC20: an item with no balance row at any Warehouse answers 200 with no Warehouse, no row, and zeros", async () => {
        const body = await card("rm", ids.none!, {});

        expect(body.location).toBeNull();
        expect(body.locations).toEqual([]);
        expect(body.items).toEqual([]);
        expect(body.total).toBe(0);
        expect(body.summary).toEqual({ opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 });
    });

    test("AC21: 30 movements in the range: page 1 shows Saldo awal and the 25 oldest, page 2 the last 5, with the running balance", async () => {
        const params = { location_slug: `${P}grm-prd`, period_month: M0, period_month_to: M0 };
        const first = await card("rm", ids.page!, params);
        const second = await card("rm", ids.page!, { ...params, page: "2" });

        expect(first.total).toBe(30);
        expect(first.items).toHaveLength(25);
        expect(second.items).toHaveLength(5);
        expect(first.summary.opening_qty).toBe(PAGE_OPENING);
        expect(second.summary).toEqual(first.summary);
        expect(first.items.map((row) => row.balance_qty)).toEqual(PAGE_BALANCES.slice(0, 25));
        expect(second.items.map((row) => row.balance_qty)).toEqual(PAGE_BALANCES.slice(25));
        expect(first.summary.closing_qty).toBe(PAGE_BALANCES.at(-1)!);
        expect(second.page).toBe(2);
        const all = [...first.items, ...second.items];
        expect(all.map((row) => row.id)).toEqual([...all.map((row) => row.id)].sort((a, b) => a - b));
    });

    test("BR17: take sets the page size", async () => {
        const body = await card("rm", ids.page!, { location_slug: `${P}grm-prd`, take: "10", page: "3" });

        expect(body.take).toBe(10);
        expect(body.items.map((row) => row.balance_qty)).toEqual(PAGE_BALANCES.slice(20, 30));
    });

    test("the stock condition picks its own key: GOOD 8 and REJECT 3 do not mix", async () => {
        const good = await card("rm", ids.rej!, {});
        const reject = await card("rm", ids.rej!, { stock_condition: "REJECT" });

        expect(rowsOf(good)).toEqual([["IN", 8, 0, 8]]);
        expect(rowsOf(reject)).toEqual([["IN", 3, 0, 3]]);
        expect(reject.stock_condition).toBe("REJECT");
    });

    test("AC22: the user with the FG read key and the scope of gfg-sby sees both Warehouses, and gfg-cbb loads by default", async () => {
        const body = await card("fg", ids.gor!, {}, scopedToken);

        expect(body.locations.map((place) => place.slug)).toEqual([`${P}gfg-cbb`, `${P}gfg-sby`]);
        expect(body.location?.slug).toBe(`${P}gfg-cbb`);
        expect(rowsOf(body)).toEqual([["IN", 2, 0, 2]]);
        const other = await card("fg", ids.gor!, { location_slug: `${P}gfg-sby` }, scopedToken);
        expect(rowsOf(other)).toEqual([["IN", 7, 0, 7]]);
    });

    test("AC22: a Warehouse without a balance row of the item answers 404 STOCK_LOCATION_NOT_FOUND", async () => {
        const res = await get(cardPath("fg", ids.gor!, { location_slug: `${P}grm-prd` }), scopedToken);

        expect(res.status).toBe(404);
        expect((await res.json()).code).toBe("STOCK_LOCATION_NOT_FOUND");
        const unknown = await get(cardPath("fg", ids.gor!, { location_slug: `${P}no-such-slug` }), fgToken);
        expect(unknown.status).toBe(404);
    });

    test("BR18: the default Warehouse is the first with stock above 0, else the first with a balance row", async () => {
        // gfg-cbb holds a row with qty 0 and gfg-sby holds 4: the default skips the empty row.
        const body = await card("fg", ids.gorSby!, {});

        expect(body.locations.map((place) => place.slug)).toEqual([`${P}gfg-cbb`, `${P}gfg-sby`]);
        expect(body.location?.slug).toBe(`${P}gfg-sby`);
        const empty = await card("fg", ids.gorSby!, { location_slug: `${P}gfg-cbb` });
        expect(rowsOf(empty)).toEqual([["IN", 3, 0, 3], ["OUT", 0, 3, 0]]);
    });

    test("AB4: an FG item on the RM route and an RM item on the FG route answer 404 STOCK_ITEM_NOT_FOUND", async () => {
        const fgOnRm = await get(cardPath("rm", ids.gor!), rmToken);
        const rmOnFg = await get(cardPath("fg", ids.fo!), fgToken);

        expect(fgOnRm.status).toBe(404);
        expect((await fgOnRm.json()).code).toBe("STOCK_ITEM_NOT_FOUND");
        expect(rmOnFg.status).toBe(404);
        expect((await rmOnFg.json()).code).toBe("STOCK_ITEM_NOT_FOUND");
    });

    test("AB4: a token without the key of the type answers 403 on the route of that type", async () => {
        expect((await get(cardPath("fg", ids.gor!), rmToken)).status).toBe(403);
        expect((await get(cardPath("rm", ids.fo!), fgToken)).status).toBe(403);
        expect((await get(cardPath("fg", ids.gor!), await tokenWith(["warehouse:read"]))).status).toBe(403);
    });

    test("404 STOCK_ITEM_NOT_FOUND for a missing item and a trashed item", async () => {
        const missing = await get(cardPath("fg", randomUUID()), fgToken);
        const trashed = await get(cardPath("fg", ids.del!), fgToken);

        expect(missing.status).toBe(404);
        expect((await missing.json()).code).toBe("STOCK_ITEM_NOT_FOUND");
        expect(trashed.status).toBe(404);
        expect((await trashed.json()).code).toBe("STOCK_ITEM_NOT_FOUND");
    });

    test("401 without a token", async () => {
        expect((await get(cardPath("fg", ids.gor!))).status).toBe(401);
        expect((await get(cardPath("rm", ids.fo!))).status).toBe(401);
    });

    test("the card is a read: it answers no-store and writes no activity log", async () => {
        const before = await prisma.loggingActivity.count();
        const res = await get(cardPath("rm", ids.fo!), rmToken);

        expect(res.status).toBe(200);
        expect(res.headers.get("Cache-Control")).toBe("no-store");
        expect(await prisma.loggingActivity.count()).toBe(before);
    });
});

describe("GET /api/app/warehouse/item-stock/:itemId/card (AB5, validation)", () => {
    const itemId = randomUUID();
    let token = "";

    beforeAll(async () => {
        token = await tokenWith([FG_READ]);
    });

    test("AB5: a range of 13 months answers 422, and a range of exactly 12 months passes validation", async () => {
        const over = await get(cardPath("fg", itemId, { period_month: monthKey(-12), period_month_to: monthKey(0) }), token);
        const exact = await get(cardPath("fg", itemId, { period_month: monthKey(-11), period_month_to: monthKey(0) }), token);

        expect(over.status).toBe(422);
        // The item does not exist: a request that passes validation reaches the item lookup.
        expect(exact.status).toBe(404);
    });

    test("AB5: a page size above 100 answers 422", async () => {
        expect((await get(cardPath("fg", itemId, { take: "101" }), token)).status).toBe(422);
        expect((await get(cardPath("fg", itemId, { take: "0" }), token)).status).toBe(422);
    });

    test("api.md: a range that ends before it starts, and a month after this month, answer 422", async () => {
        expect((await get(cardPath("fg", itemId, { period_month: monthKey(0), period_month_to: monthKey(-1) }), token)).status).toBe(422);
        expect((await get(cardPath("fg", itemId, { period_month: monthKey(1), period_month_to: monthKey(1) }), token)).status).toBe(422);
    });

    test("api.md: an item id that is not a GUID, a bad stock condition, and a bad page answer 422", async () => {
        expect((await get(cardPath("fg", "not-a-guid"), token)).status).toBe(422);
        expect((await get(cardPath("fg", itemId, { stock_condition: "BROKEN" }), token)).status).toBe(422);
        expect((await get(cardPath("fg", itemId, { page: "0" }), token)).status).toBe(422);
    });

    test("route order: /summary and /locations still match their own routes, not :itemId", async () => {
        expect((await get(`${BASE}/fg/summary`, token)).status).toBe(200);
        expect((await get(`${BASE}/fg/locations`, token)).status).toBe(200);
    });
});

describe("Kartu Stok read cost and snapshot (D09, L389)", () => {
    const S = "isq-";
    const M1 = monthKey(-1);
    const M0 = monthKey(0);
    let prd = "";
    const ids: Record<string, string> = {};

    beforeAll(async () => {
        await cleanupItemStock(S);
        prd = await newWarehouse({ slug: `${S}grm-prd`, name: "ISQ Produksi", types: ["RAW_MATERIAL"] });
        ids.one = await newItem("RM", `${S}ONE`, `${S}One`);
        ids.many = await newItem("RM", `${S}MANY`, `${S}Many`);
        await postStock(prd, [{ itemId: ids.one!, itemType: "RM", delta: 4 }]);
        for (let index = 0; index < 12; index += 1) await postStock(prd, [{ itemId: ids.many!, itemType: "RM", delta: 1 }]);
    });

    afterAll(() => cleanupItemStock(S));

    // A client that runs the callback in the real transaction and calls `onStatement` for each call on the transaction.
    const countedClient = (onStatement: () => void): ItemStockSnapshotClient => ({
        $transaction: (async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options: unknown) =>
            prisma.$transaction((tx) => callback(countingTx(tx, onStatement)), options as TxOptions)) as ItemStockSnapshotClient["$transaction"],
    });

    // After the n-th `$queryRaw` of the read answers, `onResult` runs and its return value replaces that answer.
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

    const run = async (itemId: string, params: Record<string, unknown>) => {
        let statements = 0;
        const parsed = QueryItemStockCardSchema.parse({ period_month: M1, period_month_to: M0, ...params });
        const body = await stockService.card("RM", itemId, parsed, countedClient(() => { statements += 1; }));
        return { statements, body };
    };

    test("D09: 1 row, 12 rows, and a page of 5 rows run the same number of statements", async () => {
        const one = await run(ids.one!, {});
        const many = await run(ids.many!, {});
        const paged = await run(ids.many!, { take: 5, page: 2 });

        expect(one.body.items).toHaveLength(1);
        expect(many.body.items).toHaveLength(12);
        expect(paged.body.items).toHaveLength(5);
        // The read-only mark, the statement timeout (F3), the item, the Warehouses, the summary, and the page.
        expect(one.statements).toBe(6);
        expect(many.statements).toBe(one.statements);
        expect(paged.statements).toBe(one.statements);
    });

    test("L389: an IN that commits after the summary statement is not in the page of the same read", async () => {
        const itemId = await newItem("RM", `${S}SNAP`, `${S}Snap`);
        await postStock(prd, [{ itemId, itemType: "RM", delta: 10 }]);
        const parsed = QueryItemStockCardSchema.parse({ period_month: M0, period_month_to: M0 });

        // `$queryRaw` statements: 1 the item, 2 the Warehouses, 3 the summary, 4 the page.
        const body = await stockService.card("RM", itemId, parsed, clientAfterStatement(3, async (result) => {
            await postStock(prd, [{ itemId, itemType: "RM", delta: 5 }]);
            return result;
        }));

        expect(body.total).toBe(1);
        expect(body.items.map((row) => row.balance_qty)).toEqual([10]);
        expect(body.summary.closing_qty).toBe(10);
        const next = await stockService.card("RM", itemId, parsed);
        expect(next.items.map((row) => row.balance_qty)).toEqual([10, 15]);
    });
});

// S7e (BR67, BR75, AC126): the Kondisi filter RETURN of the Kartu Stok reads the RETURN movements and balance of the key.
describe("GET /api/app/warehouse/item-stock/:itemId/card (Kondisi RETURN, S7e)", () => {
    const C = "s7ec-";

    test("the Kondisi RETURN shows the RETURN movement and its balance, and GOOD stays out of the rows", async () => {
        await cleanupItemStock(C);
        try {
            const sby = await newWarehouse({ slug: `${C}gfg-sby`, name: "S7EC Sidoarjo", types: ["FINISH_GOODS"] });
            const gor = await newItem("FG", `${C}GOR-30`, `${C}Gor 30`);
            await postStock(sby, [{ itemId: gor, itemType: "FG", delta: 7 }]);
            await postStock(sby, [{ itemId: gor, itemType: "FG", condition: "RETURN", delta: 3 }]);
            const token = await tokenWith(["warehouse:item-stock:fg:read"]);

            const res = await get(cardPath("fg", gor, { location_slug: `${C}gfg-sby`, stock_condition: "RETURN" }), token);

            expect(res.status).toBe(200);
            const body = ResponseItemStockCardSchema.parse((await res.json()).data);
            expect(body.stock_condition).toBe("RETURN");
            expect(body.summary).toEqual({ opening_qty: 0, in_qty: 3, out_qty: 0, closing_qty: 3 });
            expect(body.items.map((row) => row.balance_qty)).toEqual([3]);
        } finally {
            await cleanupItemStock(C);
        }
    });
});
