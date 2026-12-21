import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Prisma, type ItemType } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import * as ledger from "../../../lib/item-stock-ledger.js";
import { postQcLotStock, postQcReceiptRows, type QcLotStockEntry } from "../../../modules/application/qc/internal/qc-item-stock.shared.js";
import { DIRECT_STOCK_SHORT_MESSAGE } from "../../../modules/application/qc/internal/direct-stock.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { createItem } from "../../../modules/application/item/item.service.js";

// Local fixtures: `warehouse/stock/stock.fixture.ts` imports the whole app, which stays red until T6 (plan N1).
const FIXTURE_UNIT = "QIS UNIT";
const FIXTURE_CATEGORY = "QIS Kategori";

async function newWarehouse(input: { slug: string; name: string; types: Array<"FINISH_GOODS" | "RAW_MATERIAL"> }): Promise<string> {
    return (await prisma.warehouse.create({ data: { slug: input.slug, name: input.name, type: input.types, stock_role: "STANDARD", updated_by: "qc-item-stock-test@test.local" } })).id;
}

async function newItem(type: "FG" | "RM", sku: string, name: string): Promise<string> {
    const actor = "qc-item-stock-test@test.local";
    const dto = type === "FG"
        ? await createItem({ type: "FG", data: { sku, name, category: FIXTURE_CATEGORY, unit: FIXTURE_UNIT, size: 9931, gender: "WOMEN" } }, actor)
        : await createItem({ type: "RM", data: { sku, name, category: FIXTURE_CATEGORY, unit: FIXTURE_UNIT } }, actor);
    return dto.id;
}

async function cleanupItemStock(prefix: string): Promise<void> {
    await prisma.itemStockMovement.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.itemStockBalance.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
    await prisma.itemStockMovement.deleteMany({ where: { warehouse: { slug: { startsWith: prefix } } } });
    await prisma.itemStockBalance.deleteMany({ where: { warehouse: { slug: { startsWith: prefix } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: prefix } } });
}

// T5: the QC item ledger adapter (final-decision plan → Item ledger adapter, D3, D4, BR2, N2). The lot rows come from a stubbed
// `qCLot.findMany` (the adapter reads them in one statement); the ledger, the locks, and the balances are real Postgres.

const P = "qis-";
const TX = { maxWait: 20_000, timeout: 30_000 };
const ACTOR = "qc-item-stock-test@test.local";

type Ids = { whA: string; whB: string; fg: string; rm: string; rm2: string };
const ids = {} as Ids;

type LotRow = { id: string; item_id: string; item_type: ItemType; ratio_n?: number; ratio_d?: number };

// The row shape of `qcItemLineSelect`: the PO line with the frozen factor and its item.
const lotRow = (lot: LotRow) => ({
    id: lot.id,
    item_id: lot.item_id,
    item_type: lot.item_type,
    incoming_item: {
        po_item: {
            unit: { id: 1, name: "BOX" },
            item_unit_ratio_n: new Prisma.Decimal(lot.ratio_n ?? 1),
            item_unit_ratio_d: new Prisma.Decimal(lot.ratio_d ?? 1),
            item: { id: lot.item_id, sku: "x", name: "x", type: lot.item_type, unit: { id: 2, name: "PCS" } },
        },
    },
});

// A Prisma delegate is rebuilt on each access, so a spy on it never reaches the adapter: wrap the client instead.
const lotsTx = (tx: Prisma.TransactionClient, lots: LotRow[]): Prisma.TransactionClient =>
    new Proxy(tx, { get: (target, prop) => (prop === "qCLot" ? { findMany: async () => lots.map(lotRow) } : Reflect.get(target, prop)) });

const entry = (lot: string, warehouse_id: string, delta: Prisma.Decimal.Value, stock_condition: QcLotStockEntry["stock_condition"] = "GOOD"): QcLotStockEntry =>
    ({ lot_id: lot, warehouse_id, stock_condition, delta });

const qty = async (item_id: string, warehouse_id: string, condition = "GOOD"): Promise<string> =>
    (await prisma.itemStockBalance.findFirst({ where: { item_id, warehouse_id, stock_condition: condition as "GOOD" } }))?.qty.toFixed() ?? "0";

const context = (key?: string) => ({ actor: ACTOR, reason: "qc item stock test", ...(key ? { idempotency: { scope: `${P}scope`, request_hash: "hash-1" } } : {}) });

async function seedStock(item_id: string, item_type: ItemType, warehouse_id: string, delta: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
        await ledger.lockItemStockWarehouse(tx, warehouse_id);
        await ledger.lockItemStockItems(tx, [item_id]);
        await ledger.postItemStockEntries(tx, [{ item_id, item_type, warehouse_id, stock_condition: "GOOD", delta }], { posting_group_id: randomUUID(), actor: ACTOR, reason: "seed" });
    }, TX);
}

beforeEach(async () => {
    await cleanupItemStock(P);
    ids.whA = await newWarehouse({ slug: `${P}a`, name: "QIS A", types: ["RAW_MATERIAL", "FINISH_GOODS"] });
    ids.whB = await newWarehouse({ slug: `${P}b`, name: "QIS B", types: ["RAW_MATERIAL", "FINISH_GOODS"] });
    ids.fg = await newItem("FG", `${P}fg`, "QIS FG");
    ids.rm = await newItem("RM", `${P}rm`, "QIS RM");
    ids.rm2 = await newItem("RM", `${P}rm2`, "QIS RM 2");
});

afterEach(() => { for (const fn of [ledger.lockItemStockWarehouse, ledger.lockItemStockItems, ledger.postItemStockEntries, prisma.$transaction]) (fn as { mockRestore?: () => void }).mockRestore?.(); });

afterAll(async () => { await cleanupItemStock(P); });

describe("postQcLotStock (T5, D3, D4)", () => {
    test("converts the line quantity by the frozen factor", async () => {
        const lot = randomUUID();
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.fg, item_type: "FG", ratio_n: 12, ratio_d: 1 }]);
            return postQcLotStock(db,[entry(lot, ids.whA, 2)], context());
        }, TX);
        expect(await qty(ids.fg, ids.whA)).toBe("24");
        expect(result.movements).toHaveLength(1);
        expect(result.movements[0]).toMatchObject({ item_id: ids.fg, warehouse_id: ids.whA, stock_condition: "GOOD" });
        expect(result.posting_group_id).toMatch(/^[0-9a-f-]{36}$/);
    });

    test("rejects a quantity that the frozen factor makes fractional for an FG item", async () => {
        const lot = randomUUID();
        await expect(prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.fg, item_type: "FG", ratio_n: 1, ratio_d: 2 }]);
            return postQcLotStock(db,[entry(lot, ids.whA, 1)], context());
        }, TX)).rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });
    });

    test("sums the entries of one ledger key into one movement", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm, item_type: "RM" }]);
            return postQcLotStock(db,[entry(lotA, ids.whA, 5), entry(lotB, ids.whA, "7.5")], context());
        }, TX);
        expect(result.movements).toHaveLength(1);
        expect(await qty(ids.rm, ids.whA)).toBe("12.5");
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(1);
    });

    test("drops a zero sum and posts the other keys", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm2, item_type: "RM" }]);
            return postQcLotStock(db, [entry(lotA, ids.whA, 5), entry(lotA, ids.whA, -5), entry(lotB, ids.whA, 3)], context());
        }, TX);
        expect(result.movements.map((m) => m.item_id)).toEqual([ids.rm2]);
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(0);
        expect(await qty(ids.rm2, ids.whA)).toBe("3");
    });

    test("posts nothing when every sum is zero", async () => {
        const lot = randomUUID();
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.rm, item_type: "RM" }]);
            return postQcLotStock(db, [entry(lot, ids.whA, 4), entry(lot, ids.whA, -4)], context());
        }, TX);
        expect(result.movements).toEqual([]);
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(0);
    });

    test("locks the Warehouses in id order, then the items sorted, then posts (N2)", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const order: string[] = [];
        const warehouses = [ids.whA, ids.whB].sort();
        const items = [ids.rm, ids.rm2].sort();
        const lockWh = spyOn(ledger, "lockItemStockWarehouse").mockImplementation(async (...args) => { order.push(`wh:${args[1]}`); return { id: args[1], stock_role: "STANDARD", deleted_at: null }; });
        const lockItems = spyOn(ledger, "lockItemStockItems").mockImplementation(async (_tx, itemIds) => { order.push(`items:${[...itemIds].join(",")}`); return []; });
        const post = spyOn(ledger, "postItemStockEntries").mockImplementation(async (_tx, entries) => { order.push("post"); return entries.map((e) => ({ entry: e, qty_before: new Prisma.Decimal(0), qty_after: new Prisma.Decimal(0), movement_id: 1 })); });
        await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm2, item_type: "RM" }]);
            // Entries arrive in the reverse of the lock order.
            await postQcLotStock(db,[entry(lotB, warehouses[1]!, 1), entry(lotA, warehouses[0]!, 1)], context());
        }, TX);
        expect(lockWh).toHaveBeenCalledTimes(2);
        expect(lockItems).toHaveBeenCalledTimes(1);
        expect(post).toHaveBeenCalledTimes(1);
        expect(order).toEqual([`wh:${warehouses[0]}`, `wh:${warehouses[1]}`, expect.stringMatching(/^items:/), "post"]);
        expect(order[2]).toBe(`items:${items.join(",")}`);
    });

    test("maps STOCK_INSUFFICIENT to the stock opname message", async () => {
        const lot = randomUUID();
        const failed = prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.rm, item_type: "RM" }]);
            return postQcLotStock(db, [entry(lot, ids.whA, -1)], context());
        }, TX);
        await expect(failed).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", message: DIRECT_STOCK_SHORT_MESSAGE });
    });

    test("uses one posting group for the whole action", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm2, item_type: "RM" }]);
            return postQcLotStock(db, [entry(lotA, ids.whA, 1), entry(lotB, ids.whB, 2)], context());
        }, TX);
        const groups = await prisma.itemStockMovement.findMany({ where: { item_id: { in: [ids.rm, ids.rm2] } }, select: { posting_group_id: true } });
        expect(new Set(groups.map((g) => g.posting_group_id))).toEqual(new Set([result.posting_group_id]));
        expect(result.movements).toHaveLength(2);
    });

    test("passes the caller idempotency context unchanged and replays the stored result", async () => {
        const lot = randomUUID();
        const idempotency = { scope: `${P}scope`, request_hash: "hash-1" };
        const key = randomUUID();
        const post = spyOn(ledger, "postItemStockEntries");
        const run = () => prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.rm, item_type: "RM" }]);
            return postQcLotStock(db, [{ ...entry(lot, ids.whA, 5), idempotency_key: key }], { actor: ACTOR, reason: "idem", idempotency });
        }, TX);
        const first = await run();
        expect(post.mock.calls[0]![2].idempotency).toBe(idempotency);
        expect(post.mock.calls[0]![1][0]!.idempotency_key).toBe(key);
        const second = await run();
        expect(second.movements[0]!.movement_id).toBe(first.movements[0]!.movement_id);
        expect(await qty(ids.rm, ids.whA)).toBe("5");
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(1);
    });

    test("a second post of the same item waits on the first and sees its balance (T07, L381)", async () => {
        const lot = randomUUID();
        // The first action posts +10 and holds its transaction open, so it holds the item row lock.
        const first = await holdLock(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.rm, item_type: "RM" }]);
            await postQcLotStock(db, [entry(lot, ids.whA, 10)], context());
        });
        // The second action takes 10 out. It succeeds only when it waits for the first and reads its committed +10.
        const second = prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.rm, item_type: "RM" }]);
            return postQcLotStock(db, [entry(lot, ids.whA, -10)], context());
        }, TX).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        try {
            await waitForLockWaiters(1);
        } finally {
            await first.release();
        }
        const outcome = await second;
        expect(outcome.ok).toBe(true);
        expect(await qty(ids.rm, ids.whA)).toBe("0");
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(2);
    });
});

// T6a (design → Revision R3): `purchase_receipt_items.item_stock_movement_id` is unique per row, so a receipt posts ONE group per
// receipt row and never sums two rows of one ledger key. Locks, conversion, idempotency, and the shortage message are those of the sum mode.
describe("postQcReceiptRows (T6a, R3)", () => {
    test("posts one group and one movement per row, and does not sum rows of one ledger key", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm, item_type: "RM" }]);
            return postQcReceiptRows(db, [entry(lotA, ids.whA, 5, "HOLD"), entry(lotB, ids.whA, "7.5", "HOLD")], context());
        }, TX);
        expect(result).toHaveLength(2);
        expect(new Set(result.map((posting) => posting.posting_group_id)).size).toBe(2);
        expect(result.map((posting) => posting.movements.length)).toEqual([1, 1]);
        expect(new Set(result.map((posting) => posting.movements[0]!.movement_id)).size).toBe(2);
        expect(await qty(ids.rm, ids.whA, "HOLD")).toBe("12.5");
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(2);
    });

    test("converts each row by the frozen factor of its line", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.fg, item_type: "FG", ratio_n: 12, ratio_d: 1 }, { id: lotB, item_id: ids.fg, item_type: "FG", ratio_n: 6, ratio_d: 1 }]);
            return postQcReceiptRows(db, [entry(lotA, ids.whA, 2, "HOLD"), entry(lotB, ids.whA, 1, "HOLD")], context());
        }, TX);
        expect(result).toHaveLength(2);
        expect(await qty(ids.fg, ids.whA, "HOLD")).toBe("30");
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: ids.fg }, orderBy: { id: "asc" }, select: { qty: true } });
        expect(movements.map((row) => row.qty.toFixed())).toEqual(["24", "6"]);
    });

    test("keeps the index of a row that has no movement (zero quantity)", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const result = await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm2, item_type: "RM" }]);
            return postQcReceiptRows(db, [entry(lotA, ids.whA, 0, "HOLD"), entry(lotB, ids.whA, 3, "HOLD")], context());
        }, TX);
        expect(result).toHaveLength(2);
        expect(result[0]!.movements).toEqual([]);
        expect(result[1]!.movements).toHaveLength(1);
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(0);
    });

    test("returns an empty list for no rows", async () => {
        expect(await prisma.$transaction((tx) => postQcReceiptRows(tx, [], context()), TX)).toEqual([]);
    });

    test("locks the Warehouses once in id order, then the items once, then posts row by row (N2)", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const order: string[] = [];
        const warehouses = [ids.whA, ids.whB].sort();
        const lockWh = spyOn(ledger, "lockItemStockWarehouse").mockImplementation(async (...args) => { order.push(`wh:${args[1]}`); return { id: args[1], stock_role: "STANDARD", deleted_at: null }; });
        const lockItems = spyOn(ledger, "lockItemStockItems").mockImplementation(async (_tx, itemIds) => { order.push(`items:${[...itemIds].join(",")}`); return []; });
        const post = spyOn(ledger, "postItemStockEntries").mockImplementation(async (_tx, entries) => { order.push("post"); return entries.map((e) => ({ entry: e, qty_before: new Prisma.Decimal(0), qty_after: new Prisma.Decimal(0), movement_id: 1 })); });
        await prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm2, item_type: "RM" }]);
            await postQcReceiptRows(db, [entry(lotB, warehouses[1]!, 1, "HOLD"), entry(lotA, warehouses[0]!, 1, "HOLD")], context());
        }, TX);
        expect(lockWh).toHaveBeenCalledTimes(2);
        expect(lockItems).toHaveBeenCalledTimes(1);
        expect(post).toHaveBeenCalledTimes(2);
        expect(order).toEqual([`wh:${warehouses[0]}`, `wh:${warehouses[1]}`, `items:${[ids.rm, ids.rm2].sort().join(",")}`, "post", "post"]);
    });

    test("maps STOCK_INSUFFICIENT to the stock opname message", async () => {
        const lot = randomUUID();
        const failed = prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lot, item_id: ids.rm, item_type: "RM" }]);
            return postQcReceiptRows(db, [entry(lot, ids.whA, -1, "HOLD")], context());
        }, TX);
        await expect(failed).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT", message: DIRECT_STOCK_SHORT_MESSAGE });
    });

    test("passes the caller idempotency context and the key of each row, and replays the stored rows", async () => {
        const [lotA, lotB] = [randomUUID(), randomUUID()];
        const idempotency = { scope: `${P}scope`, request_hash: "hash-1" };
        const [keyA, keyB] = [randomUUID(), randomUUID()];
        const post = spyOn(ledger, "postItemStockEntries");
        const run = () => prisma.$transaction(async (tx) => {
            const db = lotsTx(tx, [{ id: lotA, item_id: ids.rm, item_type: "RM" }, { id: lotB, item_id: ids.rm, item_type: "RM" }]);
            return postQcReceiptRows(db, [{ ...entry(lotA, ids.whA, 5, "HOLD"), idempotency_key: keyA }, { ...entry(lotB, ids.whA, 2, "HOLD"), idempotency_key: keyB }], { actor: ACTOR, reason: "idem", idempotency });
        }, TX);
        const first = await run();
        expect(post.mock.calls.map((call) => call[1][0]!.idempotency_key)).toEqual([keyA, keyB]);
        expect(post.mock.calls.every((call) => call[2].idempotency === idempotency)).toBe(true);
        const second = await run();
        expect(second.map((posting) => posting.movements[0]!.movement_id)).toEqual(first.map((posting) => posting.movements[0]!.movement_id));
        expect(await qty(ids.rm, ids.whA, "HOLD")).toBe("7");
        expect(await prisma.itemStockMovement.count({ where: { item_id: ids.rm } })).toBe(2);
    });
});
