import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../config/prisma.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../lib/item-stock-ledger.js";
import { cleanItemTrash, cleanItemTrashIn, trashItem as trashItemRow, type CleanTrashResult } from "../../modules/application/item/shared/item-trash.shared.js";
import { adjust } from "../../modules/application/warehouse/item-stock/stock/stock.service.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { TEST_STAFF_ID } from "../setup.js";
import { cleanupItemStock, monthDate, monthKey, newItem, newWarehouse, postStock, trashItem } from "../warehouse/item-stock/stock.fixture.js";

// AB6 (BR19, D14): Clean Trash against a posting to the same item. Each test holds one lock inside a transaction,
// starts the racer, waits until the racer blocks on that lock, then releases it (L354 pattern). The racer is the real
// adjust path: Warehouse FOR SHARE first, then the items row FOR UPDATE. The answer is one of two outcomes: the posting
// commits and the item stays, or the delete commits and the posting fails. A stock row never exists without its item.

const P = "idr-";
const ACTOR = "item-stock-delete-guard-race@test.local";
const WAREHOUSE = `${P}gdg`;
const actor = { id: TEST_STAFF_ID, email: ACTOR };

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
    promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

// One IN of 1 through the real adjust path, in the current month.
const adjustIn = (itemId: string) =>
    adjust(
        "RM",
        {
            item_id: itemId,
            location_slug: WAREHOUSE,
            period_month: monthKey(0),
            mode: "IN",
            qty: 1,
            reason: "Adjust",
            idempotency_key: randomUUID(),
        },
        actor,
    );

async function warehouseId(): Promise<string> {
    return (await prisma.warehouse.findUniqueOrThrow({ where: { slug: WAREHOUSE }, select: { id: true } })).id;
}

async function cleanup(): Promise<void> {
    await cleanupItemStock(P);
}

beforeEach(async () => {
    await cleanup();
    await newWarehouse({ slug: WAREHOUSE, name: "IDR Gudang", types: ["RAW_MATERIAL"] });
});
afterAll(cleanup);

describe("item stock delete guard: held-lock race, Clean Trash against a posting (AB6, BR19)", () => {
    test("Clean Trash holds the Trash item without history: the posting waits, fails after the delete, and writes no row", async () => {
        const item = await newItem("RM", `${P}a`, "IDR A");
        await trashItem(item);
        const batch = await holdLock(async (tx) => {
            await cleanItemTrashIn(tx, "RM");
        });

        const posting = settle(adjustIn(item));
        try {
            await waitForLockWaiters(1);
        } finally {
            await batch.release();
        }
        const outcome = await posting;

        expect(outcome.ok).toBe(false);
        expect(outcome).toMatchObject({ error: { statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" } });
        expect(await prisma.item.count({ where: { id: item } })).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { item_id: item } })).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { item_id: item } })).toBe(0);
    });

    test("Clean Trash holds the Trash item with stock history: it is skipped, the posting waits and fails, and the balance stays", async () => {
        const item = await newItem("RM", `${P}b`, "IDR B");
        await postStock(await warehouseId(), [{ itemId: item, itemType: "RM", period: monthDate(monthKey(0)), delta: 3 }]);
        await trashItem(item);
        let batch: CleanTrashResult | undefined;
        const hold = await holdLock(async (tx) => {
            batch = await cleanItemTrashIn(tx, "RM");
        });

        const posting = settle(adjustIn(item));
        try {
            await waitForLockWaiters(1);
        } finally {
            await hold.release();
        }
        const outcome = await posting;

        expect(batch).toMatchObject({ count: 0, skus: [] });
        expect(batch?.skips.stock).toBe(1);
        expect(outcome.ok).toBe(false);
        expect(outcome).toMatchObject({ error: { statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" } });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
        const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: item } });
        expect(Number(balance.qty)).toBe(3);
        expect(await prisma.itemStockMovement.count({ where: { item_id: item } })).toBe(1);
    });

    test("the posting commits first: the Trash write waits, then Clean Trash skips the item, and the item stays", async () => {
        const item = await newItem("RM", `${P}c`, "IDR C");
        const whId = await warehouseId();
        const posting = await holdLock(async (tx) => {
            await lockItemStockWarehouse(tx, whId);
            await lockItemStockItems(tx, [item]);
            await postItemStockEntries(
                tx,
                [{ item_id: item, item_type: "RM", warehouse_id: whId, stock_condition: "GOOD", period_month: monthDate(monthKey(0)), delta: 4 }],
                { posting_group_id: randomUUID(), actor: ACTOR, reason: "Adjust" },
            );
        });

        const trash = settle(trashItemRow("RM", item, ACTOR));
        try {
            await waitForLockWaiters(1);
        } finally {
            await posting.release();
        }

        expect((await trash).ok).toBe(true);
        expect(await cleanItemTrash("RM")).toMatchObject({ count: 0, skipped: 1, skus: [], skips: { stock: 1 } });
        expect(await prisma.item.count({ where: { id: item } })).toBe(1);
        const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: item } });
        expect(Number(balance.qty)).toBe(4);
    });
});
