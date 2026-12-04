import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../lib/item-stock-ledger.js";
import { adjust } from "../../../modules/application/warehouse/item-stock/stock/stock.service.js";
import { adjustRequestHash, adjustScope } from "../../../modules/application/warehouse/item-stock/stock/stock-write.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { cleanupItemStock, newItem, newWarehouse, postStock, trashItem } from "./stock.fixture.js";

// Race tests of the adjust posting (api.md → Behavior rules; BR5, BR9, item-stock-live BR12, AB1, AB2). Two kinds: a held-lock race that
// is deterministic (L354 pattern: hold the item lock, start the racers, release), and a parallel race. A test that only
// runs calls in parallel is not enough, so the held-lock test proves the racers wait on the item lock first.

const P = "isb-";
const EMAIL = "item-stock-adjust-race@test.local";
const actor = { id: TEST_STAFF_ID, email: EMAIL };
const FG_WH = `${P}gfg-sby`;
const RM_WH = `${P}grm-prd`;

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
    promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));

const input = (itemId: string, over: Record<string, unknown> = {}) => ({
    item_id: itemId,
    location_slug: RM_WH,
    mode: "IN" as const,
    qty: 1,
    reason: "Adjust",
    idempotency_key: randomUUID(),
    ...over,
});

const adjustMovements = (itemId: string) =>
    prisma.itemStockMovement.findMany({ where: { item_id: itemId, reason: "Adjust" }, orderBy: { id: "asc" } });

async function freshRm(): Promise<string> {
    const token = randomUUID().slice(0, 8);
    return newItem("RM", `${P}rm-${token}`, `ISB RM ${token}`);
}

beforeAll(async () => {
    await cleanupItemStock(P);
    await newWarehouse({ slug: FG_WH, name: "ISB Gudang FG", types: ["FINISH_GOODS"] });
    await newWarehouse({ slug: RM_WH, name: "ISB Gudang RM", types: ["RAW_MATERIAL"] });
});

afterAll(async () => {
    await cleanupItemStock(P);
});

describe("item stock adjust: held-lock and parallel races (AB1, AB2)", () => {
    test("AB1: two OUT 1 against GOOD 1 wait on the item lock; one succeeds and one is refused", async () => {
        const itemId = await freshRm();
        const rmWh = await prisma.warehouse.findUniqueOrThrow({ where: { slug: RM_WH }, select: { id: true } });
        await postStock(rmWh.id, [{ itemId, itemType: "RM", delta: 1 }]);

        const held = await holdLock(async (tx) => {
            await lockItemStockItems(tx, [itemId]);
        });
        const racers = [
            settle(adjust("RM", input(itemId, { mode: "OUT" }), actor)),
            settle(adjust("RM", input(itemId, { mode: "OUT" }), actor)),
        ];
        await waitForLockWaiters(2);
        await held.release();
        const results = await Promise.all(racers);

        const winners = results.filter((result) => result.ok);
        const losers = results.filter((result): result is { ok: false; error: unknown } => !result.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect(losers[0]!.error).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } });
        expect(Number(balance.qty)).toBe(0);
        expect(await adjustMovements(itemId)).toHaveLength(1);
    });

    test("AB1: twenty parallel OUT 1 against GOOD 5 leave five successes, fifteen refusals, and the balance at 0", async () => {
        const itemId = await freshRm();
        const rmWh = await prisma.warehouse.findUniqueOrThrow({ where: { slug: RM_WH }, select: { id: true } });
        await postStock(rmWh.id, [{ itemId, itemType: "RM", delta: 5 }]);

        const results = await Promise.all(
            Array.from({ length: 20 }, () => settle(adjust("RM", input(itemId, { mode: "OUT" }), actor))),
        );

        expect(results.filter((result) => result.ok)).toHaveLength(5);
        const refused = results.filter((result): result is { ok: false; error: unknown } => !result.ok);
        expect(refused).toHaveLength(15);
        for (const result of refused) {
            expect(result.error).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        }
        const rows = await adjustMovements(itemId);
        expect(rows).toHaveLength(5);
        expect(rows.map((row) => Number(row.qty_after)).sort((left, right) => left - right)).toEqual([0, 1, 2, 3, 4]);
        const balances = await prisma.itemStockBalance.findMany({ where: { item_id: itemId } });
        expect(balances).toHaveLength(1);
        expect(Number(balances[0]!.qty)).toBe(0);
    });

    test("AB2: five parallel identical requests with one key post once and all answer the same movement", async () => {
        const itemId = await freshRm();
        const request = input(itemId, { mode: "IN", qty: 5 });

        const results = await Promise.all(
            Array.from({ length: 5 }, () => settle(adjust("RM", request, actor))),
        );

        const answers = results.map((result) => (result.ok ? result.value : null));
        expect(answers.every((answer) => answer !== null)).toBe(true);
        expect(new Set(answers.map((answer) => answer!.data.movement.id)).size).toBe(1);
        expect(answers.filter((answer) => answer!.data.replayed === false)).toHaveLength(1);
        expect(await adjustMovements(itemId)).toHaveLength(1);
        const balance = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } });
        expect(Number(balance.qty)).toBe(5);
    });
});

describe("item stock adjust: concurrent idempotency (S11)", () => {
    test("a request with the same key on another item answers IDEMPOTENCY_CONFLICT, not a posting conflict", async () => {
        const first = await freshRm();
        const second = await freshRm();
        const rmWh = await prisma.warehouse.findUniqueOrThrow({ where: { slug: RM_WH }, select: { id: true } });
        const key = randomUUID();
        // The held posting stores the key first, on another item and with another hash. The service insert then
        // waits on that uncommitted key, and the commit turns it into a unique violation on the key.
        const held = await holdLock(async (tx) => {
            await lockItemStockWarehouse(tx, rmWh.id);
            await lockItemStockItems(tx, [first]);
            await postItemStockEntries(
                tx,
                [{
                    item_id: first,
                    item_type: "RM",
                    warehouse_id: rmWh.id,
                    stock_condition: "GOOD",
                    delta: 5,
                    idempotency_key: key,
                }],
                {
                    posting_group_id: randomUUID(),
                    actor: EMAIL,
                    reason: "Adjust",
                    idempotency: { scope: adjustScope(TEST_STAFF_ID), request_hash: "0".repeat(64) },
                },
            );
        });
        const pending = settle(adjust("RM", input(second, { idempotency_key: key, qty: 5 }), actor));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await pending;
        expect(outcome).toMatchObject({ ok: false, error: { statusCode: 409, code: "IDEMPOTENCY_CONFLICT" } });
        expect(await adjustMovements(second)).toHaveLength(0);
        expect(await prisma.itemStockBalance.count({ where: { item_id: second } })).toBe(0);
    });
});

describe("item stock adjust: a replay after an item or Warehouse went to Trash (S11)", () => {
    test("a retry with the same key and body answers the first result after the item went to Trash", async () => {
        const itemId = await freshRm();
        const body = input(itemId, { mode: "IN", qty: 3 });
        const first = await adjust("RM", body, actor);

        await trashItem(itemId);
        const retry = await adjust("RM", body, actor);

        expect(retry.data.replayed).toBe(true);
        expect(retry.data.movement.id).toBe(first.data.movement.id);
        expect(await adjustMovements(itemId)).toHaveLength(1);
    });

    test("a concurrent identical retry answers the first result when the item went to Trash while it waited", async () => {
        const itemId = await freshRm();
        const rmWh = await prisma.warehouse.findUniqueOrThrow({ where: { slug: RM_WH }, select: { id: true } });
        const body = input(itemId, { mode: "IN", qty: 5 });
        // The first posting holds the item lock, stores the key, trashes the item, and commits after the retry waits.
        const held = await holdLock(async (tx) => {
            await lockItemStockWarehouse(tx, rmWh.id);
            await lockItemStockItems(tx, [itemId]);
            await postItemStockEntries(
                tx,
                [{
                    item_id: itemId,
                    item_type: "RM",
                    warehouse_id: rmWh.id,
                    stock_condition: "GOOD",
                    delta: 5,
                    idempotency_key: body.idempotency_key,
                }],
                {
                    posting_group_id: randomUUID(),
                    actor: EMAIL,
                    reason: "Adjust",
                    idempotency: { scope: adjustScope(TEST_STAFF_ID), request_hash: adjustRequestHash("RM", body) },
                },
            );
            await tx.item.update({ where: { id: itemId }, data: { deleted_at: new Date() } });
        });
        const retry = settle(adjust("RM", body, actor));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await retry;
        expect(outcome).toMatchObject({ ok: true, value: { data: { replayed: true } } });
        expect(await adjustMovements(itemId)).toHaveLength(1);
        expect(Number((await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId } })).qty)).toBe(5);
    });

    test("a concurrent identical retry answers the first result when its Warehouse went to Trash while it waited", async () => {
        const itemId = await freshRm();
        const trashSlug = `${P}gwh-trash`;
        const trashId = await newWarehouse({ slug: trashSlug, name: "ISB Gudang Sampah", types: ["RAW_MATERIAL"] });
        const body = input(itemId, { mode: "IN", qty: 4, location_slug: trashSlug });
        const held = await holdLock(async (tx) => {
            await lockItemStockWarehouse(tx, trashId);
            await lockItemStockItems(tx, [itemId]);
            await postItemStockEntries(
                tx,
                [{
                    item_id: itemId,
                    item_type: "RM",
                    warehouse_id: trashId,
                    stock_condition: "GOOD",
                    delta: 4,
                    idempotency_key: body.idempotency_key,
                }],
                {
                    posting_group_id: randomUUID(),
                    actor: EMAIL,
                    reason: "Adjust",
                    idempotency: { scope: adjustScope(TEST_STAFF_ID), request_hash: adjustRequestHash("RM", body) },
                },
            );
            await tx.warehouse.update({ where: { id: trashId }, data: { deleted_at: new Date() } });
        });
        const retry = settle(adjust("RM", body, actor));
        await waitForLockWaiters(1);
        await held.release();

        const outcome = await retry;
        expect(outcome).toMatchObject({ ok: true, value: { data: { replayed: true } } });
        expect(await adjustMovements(itemId)).toHaveLength(1);
    });
});
