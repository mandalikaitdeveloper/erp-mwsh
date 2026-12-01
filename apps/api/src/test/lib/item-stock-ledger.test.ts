import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { ItemType, Prisma, StockCondition } from "@prisma/client";
import prisma from "../../config/prisma.js";
import {
    assertItemStockCovers,
    lockItemStockItems,
    lockItemStockWarehouse,
    postItemStockEntries,
    readItemStockBalances,
    type ItemStockContext,
    type ItemStockEntry,
    type ItemStockPostingResult,
} from "../../lib/item-stock-ledger.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { countingTx } from "../fixtures/counting-tx.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";

// Item stock ledger (docs/modules/warehouse/item-stock/flow.md → Item ledger, Lock order). Service-level
// tests with real Postgres. Each test makes its own items; the cleanup removes rows by the prefix.

const PREFIX = "ist-";
const ACTOR = "ist-ledger@test.local";
const SIZE = 9931;
const NOV = new Date("2026-11-01T00:00:00.000Z");
const DEC = new Date("2026-12-01T00:00:00.000Z");
const TX = { maxWait: 20_000, timeout: 30_000 };
const warehouse = { id: "" };
let seq = 0;

type Tx = Prisma.TransactionClient;

async function cleanup(): Promise<void> {
    await prisma.itemStockMovement.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.itemStockBalance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemStockMovement.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.itemStockBalance.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    await cleanup();
    const created = await prisma.warehouse.create({
        data: { slug: `${PREFIX}gdg-a`, name: "IST Gudang A", type: ["FINISH_GOODS", "RAW_MATERIAL"] },
    });
    warehouse.id = created.id;
});

afterAll(cleanup);

async function newItem(type: ItemType): Promise<string> {
    seq += 1;
    const sku = `${PREFIX}${type.toLowerCase()}-${seq}`;
    const dto = type === "FG"
        ? await createItem({ type: "FG", data: { sku, name: `${PREFIX}FG ${seq}`, category: `${PREFIX}Parfum`, unit: `${PREFIX}UNIT`, size: SIZE, gender: "WOMEN" } }, ACTOR)
        : await createItem({ type: "RM", data: { sku, name: `${PREFIX}RM ${seq}`, category: `${PREFIX}Botol`, unit: `${PREFIX}UNIT` } }, ACTOR);
    return dto.id;
}

const ctx = (reason = "Adjust", extra: Partial<ItemStockContext> = {}): ItemStockContext => ({
    posting_group_id: randomUUID(),
    actor: ACTOR,
    reason,
    ...extra,
});

const entry = (
    itemId: string,
    itemType: ItemType,
    delta: Prisma.Decimal.Value,
    options: { period?: Date; condition?: StockCondition; key?: string; warehouseId?: string } = {},
): ItemStockEntry => ({
    item_id: itemId,
    item_type: itemType,
    warehouse_id: options.warehouseId ?? warehouse.id,
    stock_condition: options.condition ?? "GOOD",
    period_month: options.period ?? NOV,
    delta,
    idempotency_key: options.key,
});

// The caller takes the locks of the lock order (flow.md → Lock order): Warehouse FOR SHARE, then items FOR UPDATE.
async function lockForPosting(tx: Tx, warehouseId: string, itemIds: string[]): Promise<void> {
    await lockItemStockWarehouse(tx, warehouseId);
    await lockItemStockItems(tx, itemIds);
}

async function post(entries: ItemStockEntry[], context: ItemStockContext = ctx()): Promise<ItemStockPostingResult[]> {
    return prisma.$transaction(async (tx) => {
        await lockForPosting(tx, entries[0]!.warehouse_id, entries.map((row) => row.item_id));
        return postItemStockEntries(tx, entries, context);
    }, TX);
}

async function balances(itemId: string): Promise<Array<{ month: string; qty: number }>> {
    const rows = await prisma.itemStockBalance.findMany({
        where: { item_id: itemId, warehouse_id: warehouse.id, stock_condition: "GOOD" },
        orderBy: { period_month: "asc" },
    });
    return rows.map((row) => ({ month: row.period_month.toISOString().slice(0, 7), qty: Number(row.qty) }));
}

async function movementsOf(itemId: string) {
    const rows = await prisma.itemStockMovement.findMany({ where: { item_id: itemId }, orderBy: { id: "asc" } });
    return rows.map((row) => ({
        id: row.id,
        movement_type: row.movement_type,
        qty: Number(row.qty),
        qty_before: Number(row.qty_before),
        qty_after: Number(row.qty_after),
        reason: row.reason,
        actor: row.actor,
        request_hash: row.request_hash,
    }));
}

describe("AC4: an IN posts one movement with the balance before, the balance after, and the actor", () => {
    test("AC4: IN 5 on RM with GOOD 10 at a Warehouse gives 15 and one IN movement from 10 to 15", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));

        await post([entry(rm, "RM", 5)], ctx("Adjust"));

        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 15 }]);
        const movements = await movementsOf(rm);
        expect(movements).toHaveLength(2);
        expect(movements.at(-1)).toMatchObject({
            movement_type: "IN",
            qty: 5,
            qty_before: 10,
            qty_after: 15,
            reason: "Adjust",
            actor: ACTOR,
        });
    });
});

describe("AC5 and AC6: an OUT never makes a balance negative in its month or a later month", () => {
    test("AC5: OUT 6 in 2026-11 is refused because 2026-12 would be -2, and nothing changes", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10, { period: NOV })], ctx("Setup"));
        await post([entry(rm, "RM", -6, { period: DEC })], ctx("Setup"));
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 10 }, { month: "2026-12", qty: 4 }]);

        // The most that can go out is the smallest balance of 2026-11 and later: min(10, 4) = 4.
        await expect(post([entry(rm, "RM", -6, { period: NOV })])).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 4. Jumlah 6 melebihi saldo itu.",
        });

        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 10 }, { month: "2026-12", qty: 4 }]);
        expect(await movementsOf(rm)).toHaveLength(2);
    });

    test("AC6: OUT 11 with GOOD 10 is refused and the balance stays 10", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));

        await expect(post([entry(rm, "RM", -11)])).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 10. Jumlah 11 melebihi saldo itu.",
        });

        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 10 }]);
    });

    test("AC6: an FG OUT shows whole numbers, and an RM OUT shows up to two decimals without zeros", async () => {
        const fg = await newItem("FG");
        const rm = await newItem("RM");
        await post([entry(fg, "FG", 12)], ctx("Setup"));
        await post([entry(rm, "RM", 2.5)], ctx("Setup"));

        await expect(post([entry(fg, "FG", -20)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 12. Jumlah 20 melebihi saldo itu.",
        });
        await expect(post([entry(rm, "RM", -3.25)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 2.5. Jumlah 3.25 melebihi saldo itu.",
        });
    });
});

describe("AC7: a month without a row opens at the latest earlier balance, and later rows move too", () => {
    test("AC7: IN 5 in 2026-12 opens it at 10, then IN 3 in 2026-11 moves both months", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10, { period: NOV })], ctx("Setup"));

        await post([entry(rm, "RM", 5, { period: DEC })]);
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 10 }, { month: "2026-12", qty: 15 }]);

        await post([entry(rm, "RM", 3, { period: NOV })]);
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 13 }, { month: "2026-12", qty: 18 }]);
    });
});

describe("AC3 and AB3: FG whole numbers, RM two decimals, and no tampered quantity", () => {
    test("AC3: an FG IN 2.5 is refused for its decimals, and an RM IN 2.50 posts", async () => {
        const fg = await newItem("FG");
        const rm = await newItem("RM");

        await expect(post([entry(fg, "FG", 2.5)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
        await post([entry(rm, "RM", 2.5)]);

        expect(await balances(fg)).toEqual([]);
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 2.5 }]);
    });

    const tampered: Array<[string, ItemType, Prisma.Decimal.Value, string]> = [
        ["a zero delta", "RM", 0, "STOCK_QTY_INVALID"],
        ["a NaN delta", "RM", Number.NaN, "STOCK_QTY_INVALID"],
        ["a non-numeric delta", "RM", "abc", "STOCK_QTY_INVALID"],
        ["three decimals on an RM", "RM", 2.505, "STOCK_QTY_INVALID"],
        ["a huge FG quantity", "FG", 1e16, "STOCK_QTY_OUT_OF_RANGE"],
    ];
    for (const [name, type, delta, code] of tampered) {
        test(`AB3: refuses ${name} and writes no balance and no movement`, async () => {
            const item = await newItem(type);

            await expect(post([entry(item, type, delta)])).rejects.toMatchObject({ statusCode: 400, code });

            expect(await balances(item)).toEqual([]);
            expect(await movementsOf(item)).toEqual([]);
        });
    }
});

describe("AC10: the same key and hash return the stored movement; another hash conflicts", () => {
    test("AC10: a second request with the same key and hash replays the first; another hash is IDEMPOTENCY_CONFLICT", async () => {
        const rm = await newItem("RM");
        const key = randomUUID();
        const request = { scope: "ist-adjust", request_hash: "b".repeat(64) };

        const first = await post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));
        const replay = await post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));

        expect(replay[0]!.movement_id).toBe(first[0]!.movement_id);
        expect(replay[0]!.qty_after.toString()).toBe("5");
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 5 }]);
        expect(await movementsOf(rm)).toHaveLength(1);

        const other = { scope: "ist-adjust", request_hash: "c".repeat(64) };
        await expect(post([entry(rm, "RM", 7, { key })], ctx("Adjust", { idempotency: other })))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 5 }]);
    });
});

describe("AB2: the same key sent in parallel gives one movement", () => {
    test("AB2 (held lock): two identical adjusts wait for the item lock; both answer the same movement", async () => {
        const rm = await newItem("RM");
        const key = randomUUID();
        const request = { scope: "ist-adjust", request_hash: "d".repeat(64) };
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm} FOR UPDATE`;
        });

        const first = post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));
        const second = post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));
        await releaseWhenWaiting(held, 2, [first, second]);
        const [a, b] = await Promise.all([first, second]);

        expect(a[0]!.movement_id).toBe(b[0]!.movement_id);
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 5 }]);
        expect(await movementsOf(rm)).toHaveLength(1);
    });
});

describe("AB1: parallel OUT calls against one unit of stock: one succeeds", () => {
    test("AB1: 20 parallel OUT 1 against GOOD 1 give one success, 19 STOCK_INSUFFICIENT, one movement", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 1)], ctx("Setup"));

        const results = await Promise.allSettled(Array.from({ length: 20 }, () => post([entry(rm, "RM", -1)])));

        const fulfilled = results.filter((result) => result.status === "fulfilled");
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(fulfilled).toHaveLength(1);
        expect(rejected.map((result) => (result.reason as { code: string }).code)).toEqual(Array(19).fill("STOCK_INSUFFICIENT"));
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 0 }]);
        expect((await movementsOf(rm)).filter((movement) => movement.movement_type === "OUT")).toHaveLength(1);
    });

    test("AB1 (held lock): five OUT calls wait for the item lock; one succeeds", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 1)], ctx("Setup"));
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm} FOR UPDATE`;
        });

        const pending = Array.from({ length: 5 }, () => post([entry(rm, "RM", -1)]));
        await releaseWhenWaiting(held, 5, pending);
        const results = await Promise.allSettled(pending);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.flatMap((result) => (result.status === "rejected" ? [(result.reason as { code: string }).code] : []));
        expect(refused).toEqual(Array(4).fill("STOCK_INSUFFICIENT"));
        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 0 }]);
    });
});

describe("D09: the statement count does not grow with the batch", () => {
    test("D09: a batch of 500 entries runs the same number of statements as a batch of 5", async () => {
        const seed = await newItem("RM");
        const shape = await prisma.item.findUniqueOrThrow({ where: { id: seed }, select: { category_id: true, unit_id: true } });
        await prisma.item.createMany({
            data: Array.from({ length: 505 }, (_, index) => ({
                sku: `${PREFIX}bulk-${index}`,
                type: "RM" as const,
                name: `${PREFIX}Bulk ${index}`,
                category_id: shape.category_id,
                unit_id: shape.unit_id,
            })),
        });
        const rows = await prisma.item.findMany({ where: { sku: { startsWith: `${PREFIX}bulk-` } }, select: { id: true } });
        expect(rows).toHaveLength(505);
        const large = rows.slice(0, 500).map((row) => row.id);
        const small = rows.slice(500).map((row) => row.id);

        const largeStatements = await countStatements(large);
        const smallStatements = await countStatements(small);

        expect(largeStatements).toBe(smallStatements);
        expect(largeStatements).toBeLessThanOrEqual(20);
        expect(await prisma.itemStockMovement.count({ where: { item: { sku: { startsWith: `${PREFIX}bulk-` } } } })).toBe(505);
    });
});

async function countStatements(itemIds: string[]): Promise<number> {
    let calls = 0;
    await prisma.$transaction(async (tx) => {
        const counted = countingTx(tx, () => { calls += 1; });
        await lockForPosting(counted, warehouse.id, itemIds);
        await postItemStockEntries(counted, itemIds.map((id) => entry(id, "RM", 1)), ctx("Saldo awal"));
    }, TX);
    return calls;
}

/**
 * Waits until `count` racers queue on the held lock, then releases it. The release runs in `finally`,
 * so a failed wait never leaves the lock held (T07). Racers settle before return; callers assert afterwards.
 */
async function releaseWhenWaiting(held: { release: () => Promise<void> }, count: number, racers: Promise<unknown>[]): Promise<void> {
    try {
        await waitForLockWaiters(count);
    } finally {
        await held.release();
        await Promise.allSettled(racers);
    }
}

describe("L354: a trashed item or Warehouse is refused after the lock", () => {
    test("L354: an item trashed while a posting waits is refused with STOCK_ITEM_NOT_FOUND", async () => {
        const rm = await newItem("RM");
        const held = await holdLock(async (tx) => {
            await tx.item.update({ where: { id: rm }, data: { deleted_at: new Date() } });
        });

        const pending = post([entry(rm, "RM", 5)]);
        await releaseWhenWaiting(held, 1, [pending]);

        await expect(pending).rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
        expect(await movementsOf(rm)).toEqual([]);
        expect(await balances(rm)).toEqual([]);
    });

    test("L354: a Warehouse trashed while a posting waits is refused with STOCK_LOCATION_INVALID", async () => {
        const trashed = await prisma.warehouse.create({
            data: { slug: `${PREFIX}gdg-trash`, name: "IST Gudang Trash", type: ["RAW_MATERIAL"] },
        });
        const rm = await newItem("RM");
        const held = await holdLock(async (tx) => {
            await tx.warehouse.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
        });

        const pending = post([entry(rm, "RM", 5, { warehouseId: trashed.id })]);
        await releaseWhenWaiting(held, 1, [pending]);

        await expect(pending).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        expect(await prisma.itemStockMovement.count({ where: { warehouse_id: trashed.id } })).toBe(0);
    });
});

describe("readItemStockBalances and assertItemStockCovers", () => {
    test("readItemStockBalances returns the rows of the exact month only", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));
        const key = [{ item_id: rm, warehouse_id: warehouse.id, stock_condition: "GOOD" as const }];

        const november = await readItemStockBalances(prisma, key, NOV);
        const december = await readItemStockBalances(prisma, key, DEC);

        expect(november.map((row) => ({ item_id: row.item_id, qty: Number(row.qty) }))).toEqual([{ item_id: rm, qty: 10 }]);
        expect(december).toEqual([]);
        expect(await readItemStockBalances(prisma, [], NOV)).toEqual([]);
    });

    test("assertItemStockCovers refuses an OUT that a later month cannot cover, and writes nothing", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10, { period: NOV })], ctx("Setup"));
        await post([entry(rm, "RM", -6, { period: DEC })], ctx("Setup"));
        const check = (entries: ItemStockEntry[]) => prisma.$transaction((tx) => assertItemStockCovers(tx, entries), TX);

        await expect(check([entry(rm, "RM", -6, { period: NOV })])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 4. Jumlah 6 melebihi saldo itu.",
        });
        await expect(check([entry(rm, "RM", -5, { period: DEC })])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 4. Jumlah 5 melebihi saldo itu.",
        });
        await check([entry(rm, "RM", -4, { period: NOV })]);

        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 10 }, { month: "2026-12", qty: 4 }]);
    });
});

describe("ledger refusals: targets, range, replay, and conflicts", () => {
    test("a Warehouse id that matches no Warehouse is refused with STOCK_LOCATION_NOT_FOUND", async () => {
        const rm = await newItem("RM");

        await expect(post([entry(rm, "RM", 5, { warehouseId: randomUUID() })]))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_LOCATION_NOT_FOUND" });

        expect(await movementsOf(rm)).toEqual([]);
    });

    test("an item id that matches no item is refused with STOCK_ITEM_NOT_FOUND", async () => {
        await expect(post([entry(randomUUID(), "RM", 5)]))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
    });

    test("an FG item posted as RM is refused with STOCK_ITEM_NOT_FOUND and posts nothing", async () => {
        const fg = await newItem("FG");

        await expect(post([entry(fg, "RM", 5)]))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });

        expect(await movementsOf(fg)).toEqual([]);
    });

    test("a delta that lifts the balance above the limit is refused with STOCK_QTY_OUT_OF_RANGE", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", "9999999999999999.99")], ctx("Setup"));

        await expect(post([entry(rm, "RM", "0.01")]))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });

        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("a posting group reused for the same item and Warehouse is refused with STOCK_POSTING_CONFLICT", async () => {
        const rm = await newItem("RM");
        const context = ctx("Setup");
        await post([entry(rm, "RM", 5)], context);

        await expect(post([entry(rm, "RM", 3)], context))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_POSTING_CONFLICT" });

        expect(await balances(rm)).toEqual([{ month: "2026-11", qty: 5 }]);
        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("a balance row written outside the item lock makes the raw insert refuse with STOCK_POSTING_CONFLICT", async () => {
        const rm = await newItem("RM");
        const held = await holdLock(async (tx) => {
            await tx.itemStockBalance.create({
                data: { item_id: rm, item_type: "RM", warehouse_id: warehouse.id, stock_condition: "GOOD", period_month: NOV, qty: 0 },
            });
        });
        // The posting skips the item lock on purpose. Its raw INSERT then waits on the held row and fails with 23505.
        const pending = prisma.$transaction((tx) => postItemStockEntries(tx, [entry(rm, "RM", 5)], ctx()), TX);
        await releaseWhenWaiting(held, 1, [pending]);

        await expect(pending).rejects.toMatchObject({ statusCode: 409, code: "STOCK_POSTING_CONFLICT" });

        expect(await movementsOf(rm)).toEqual([]);
    });

    test("a retry of a posted key still replays after its item went to Trash", async () => {
        const rm = await newItem("RM");
        const key = randomUUID();
        const request = { scope: "ist-adjust", request_hash: "a".repeat(64) };
        const first = await post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));
        await prisma.item.update({ where: { id: rm }, data: { deleted_at: new Date() } });

        const replay = await post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));

        expect(replay[0]!.movement_id).toBe(first[0]!.movement_id);
        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("a replay race on the idempotency key reaches the caller as the unique error", async () => {
        const first = await newItem("RM");
        const second = await newItem("RM");
        const key = randomUUID();
        const held = await holdLock(async (tx) => {
            await lockForPosting(tx, warehouse.id, [first]);
            await postItemStockEntries(tx, [entry(first, "RM", 5, { key })], ctx("Adjust", {
                idempotency: { scope: "ist-adjust", request_hash: "e".repeat(64) },
            }));
        });
        const pending = post([entry(second, "RM", 5, { key })], ctx("Adjust", {
            idempotency: { scope: "ist-adjust", request_hash: "f".repeat(64) },
        }));
        await releaseWhenWaiting(held, 1, [pending]);

        await expect(pending).rejects.toMatchObject({ code: "P2002" });

        expect(await movementsOf(second)).toEqual([]);
    });
});
