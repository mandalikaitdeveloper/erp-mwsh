import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { ItemType, Prisma, StockCondition } from "@prisma/client";
import prisma from "../../config/prisma.js";
import {
    assertItemStockCovers,
    changeItemStockReservations,
    lockItemStockItems,
    lockItemStockOutlets,
    lockItemStockWarehouse,
    postItemStockEntries,
    postItemStockOpname,
    readItemStockBalances,
    type ItemStockContext,
    type ItemStockEntry,
    type ItemStockOpnameEntry,
    type ItemStockPostingResult,
    type ItemStockReservationEntry,
    type ItemStockReservationResult,
} from "../../lib/item-stock-ledger.js";
import { createItem } from "../../modules/application/item/item.service.js";
import { TEST_SUPERADMIN_ID } from "../setup.js";
import { countingTx } from "../fixtures/counting-tx.js";
import { cleanupOpnames, createItemOpnameRow, createLegacyPlanRow } from "../warehouse/stock-opname/fixtures.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { ensureQcWarehouse } from "../fixtures/qc-warehouse.js";


// Item stock ledger (docs/modules/warehouse/item-stock-live/flow.md → Ledger, Lock order). Service-level
// tests with real Postgres. One live balance row per item, Warehouse, and condition; no month key.
// Each test makes its own items; the cleanup removes rows by the prefix.

const PREFIX = "ist-";
const ACTOR = "ist-ledger@test.local";
const SIZE = 9931;
const TX = { maxWait: 20_000, timeout: 30_000 };
const warehouse = { id: "" };
const warehouseB = { id: "" };
let seq = 0;

type Tx = Prisma.TransactionClient;

async function cleanup(): Promise<void> {
    await cleanupOpnames(PREFIX);
    await prisma.itemStockMovement.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.itemStockBalance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.itemStockConditionDocument.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemStockMovement.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.itemStockBalance.deleteMany({ where: { warehouse: { slug: { startsWith: PREFIX } } } });
    await prisma.itemStockMovement.deleteMany({ where: { outlet: { slug: { startsWith: PREFIX } } } });
    await prisma.itemStockBalance.deleteMany({ where: { outlet: { slug: { startsWith: PREFIX } } } });
    // S11: the assignment rows and their clients go before the outlets (Restrict FKs).
    await prisma.integrationStockLocation.deleteMany({ where: { outlet: { slug: { startsWith: PREFIX } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: `${PREFIX}client-` } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}

beforeAll(async () => {
    await cleanup();
    const created = await prisma.warehouse.create({
        data: { slug: `${PREFIX}gdg-a`, name: "IST Gudang A", type: ["FINISH_GOODS", "RAW_MATERIAL"] },
    });
    warehouse.id = created.id;
    const second = await prisma.warehouse.create({
        data: { slug: `${PREFIX}gdg-b`, name: "IST Gudang B", type: ["FINISH_GOODS", "RAW_MATERIAL"] },
    });
    warehouseB.id = second.id;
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
    options: { condition?: StockCondition; key?: string; warehouseId?: string } = {},
): ItemStockEntry => ({
    item_id: itemId,
    item_type: itemType,
    warehouse_id: options.warehouseId ?? warehouse.id,
    stock_condition: options.condition ?? "GOOD",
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
        await lockForPosting(tx, entries[0]!.warehouse_id!, entries.map((row) => row.item_id));
        return postItemStockEntries(tx, entries, context);
    }, TX);
}

// The qty of every GOOD balance row of the item at the test Warehouse. One row per key means at most one value.
async function balances(itemId: string): Promise<number[]> {
    const rows = await prisma.itemStockBalance.findMany({
        where: { item_id: itemId, warehouse_id: warehouse.id, stock_condition: "GOOD" },
        orderBy: { id: "asc" },
    });
    return rows.map((row) => Number(row.qty));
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
        created_at: row.created_at,
    }));
}

// The database clock as stored in created_at: UTC, rounded to milliseconds, so the comparison has no rounding gap.
async function databaseClock(): Promise<Date> {
    const [row] = await prisma.$queryRaw<Array<{ now: Date }>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC')::timestamp(3) AS now`;
    return row!.now;
}

describe("AC1: an IN posts one movement with the balance before, the balance after, and the actor", () => {
    test("AC1: IN 5 on RM with GOOD 10 at a Warehouse gives one row of 15 and one IN movement from 10 to 15", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));

        await post([entry(rm, "RM", 5)], ctx("Adjust"));

        expect(await balances(rm)).toEqual([15]);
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
        // S7c1: a posting without a transfer in its context leaves stock_transfer_id null.
        const links = await prisma.itemStockMovement.findMany({ where: { item_id: rm }, select: { stock_transfer_id: true } });
        expect(links.map((row) => row.stock_transfer_id)).toEqual([null, null]);
    });
});

describe("AC2: the first posting of a key creates its row and the next posting updates the same row", () => {
    test("AC2: FG IN 12 with no row creates one row of 12, and IN 3 moves that same row to 15", async () => {
        const fg = await newItem("FG");
        expect(await prisma.itemStockBalance.count({ where: { item_id: fg } })).toBe(0);

        await post([entry(fg, "FG", 12)], ctx("Setup"));
        const [created] = await prisma.itemStockBalance.findMany({ where: { item_id: fg } });
        expect(Number(created!.qty)).toBe(12);

        await post([entry(fg, "FG", 3)]);

        const rows = await prisma.itemStockBalance.findMany({ where: { item_id: fg } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.id).toBe(created!.id);
        expect(Number(rows[0]!.qty)).toBe(15);
        expect(Object.keys(rows[0]!)).not.toContain("period_month");
    });

    test("BR1: several postings leave one live row per item, Warehouse, and condition", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 4)], ctx("Setup"));
        await post([entry(rm, "RM", 6)]);
        await post([entry(rm, "RM", -3)]);
        await post([entry(rm, "RM", 2, { condition: "HOLD" })]);
        await post([entry(rm, "RM", 1, { condition: "HOLD" })]);
        await post([entry(rm, "RM", 9, { warehouseId: warehouseB.id })]);

        const rows = await prisma.itemStockBalance.findMany({
            where: { item_id: rm },
            orderBy: [{ warehouse_id: "asc" }, { stock_condition: "asc" }],
        });

        expect(rows).toHaveLength(3);
        const byKey = new Map(rows.map((row) => [`${row.warehouse_id}|${row.stock_condition}`, Number(row.qty)]));
        expect(byKey.get(`${warehouse.id}|GOOD`)).toBe(7);
        expect(byKey.get(`${warehouse.id}|HOLD`)).toBe(3);
        expect(byKey.get(`${warehouseB.id}|GOOD`)).toBe(9);
        expect(await movementsOf(rm)).toHaveLength(6);
    });
});

describe("AC3: an OUT never makes the live balance negative", () => {
    test("AC3: FG OUT 20 with GOOD 12 is refused with the balance in the message, and the balance stays 12", async () => {
        const fg = await newItem("FG");
        await post([entry(fg, "FG", 12)], ctx("Setup"));

        await expect(post([entry(fg, "FG", -20)])).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 12. Jumlah 20 melebihi saldo itu.",
        });

        expect(await balances(fg)).toEqual([12]);
        expect(await movementsOf(fg)).toHaveLength(1);
    });

    test("AC3: an OUT of the whole balance posts and leaves one row of 0", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));

        await post([entry(rm, "RM", -10)]);

        expect(await balances(rm)).toEqual([0]);
    });

    test("AC3: an OUT of a key with no row is refused with a balance of 0 and creates no row", async () => {
        const rm = await newItem("RM");

        await expect(post([entry(rm, "RM", -1)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 0. Jumlah 1 melebihi saldo itu.",
        });

        expect(await balances(rm)).toEqual([]);
        expect(await movementsOf(rm)).toEqual([]);
    });

    test("AC3: an RM OUT shows up to two decimals without zeros", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 2.5)], ctx("Setup"));

        await expect(post([entry(rm, "RM", -3.25)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 2.5. Jumlah 3.25 melebihi saldo itu.",
        });
    });

    test("AC3: a batch that fails on one key writes no row and no movement for the other keys", async () => {
        const good = await newItem("RM");
        const empty = await newItem("RM");

        await expect(post([entry(good, "RM", 5), entry(empty, "RM", -1)])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });

        expect(await balances(good)).toEqual([]);
        expect(await movementsOf(good)).toEqual([]);
    });
});

describe("AC5: the movement time is the database time of the posting", () => {
    test("AC5: created_at is between the database clock read before and after the adjust", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));

        const before = await databaseClock();
        await post([entry(rm, "RM", 5)]);
        const after = await databaseClock();

        const posted = (await movementsOf(rm)).at(-1)!;
        expect(posted.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        expect(posted.created_at.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    test("AC5: a date field in an entry changes nothing; the movement still carries the database time", async () => {
        const rm = await newItem("RM");
        const tampered = { ...entry(rm, "RM", 5), created_at: new Date("2020-01-01T00:00:00.000Z"), occurred_on: "2020-01-01", period_month: new Date("2020-01-01T00:00:00.000Z") };

        const before = await databaseClock();
        await post([tampered as unknown as ItemStockEntry]);
        const after = await databaseClock();

        const posted = (await movementsOf(rm))[0]!;
        expect(posted.created_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
        expect(posted.created_at.getTime()).toBeLessThanOrEqual(after.getTime());
    });
});

describe("N4: the movement order follows the balance lock, not the transaction start", () => {
    test("N4: a posting that started earlier and waited on the balance lock gets the later created_at and chains qty_before", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));
        let signalStarted!: () => void;
        const started = new Promise<void>((resolve) => { signalStarted = resolve; });
        let proceed!: () => void;
        const mayProceed = new Promise<void>((resolve) => { proceed = resolve; });
        let earlyStart = new Date(0);

        // Early starts first and pins its transaction start time. It posts only after Late holds the balance lock.
        const early = prisma.$transaction(async (tx) => {
            const [row] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT (now() AT TIME ZONE 'UTC')::timestamp(3) AS now`;
            earlyStart = row!.now;
            signalStarted();
            await mayProceed;
            return postItemStockEntries(tx, [entry(rm, "RM", 3)], ctx("Early"));
        }, TX);
        await Promise.race([started, early]);
        await Bun.sleep(30);
        // The item lock is skipped on purpose: only the balance row lock orders the two postings.
        const late = await holdLock(async (tx) => {
            await postItemStockEntries(tx, [entry(rm, "RM", 4)], ctx("Late"));
        });
        proceed();
        await releaseWhenWaiting(late, 1, [early]);
        const earlyResult = await early;

        const movements = await movementsOf(rm);
        expect(movements.map((movement) => movement.reason)).toEqual(["Setup", "Late", "Early"]);
        const lateMovement = movements[1]!;
        const earlyMovement = movements[2]!;
        // The test is meaningful only when the transaction start time of Early is before the insert of Late.
        expect(earlyStart.getTime()).toBeLessThan(lateMovement.created_at.getTime());
        expect(earlyMovement.created_at.getTime()).toBeGreaterThan(lateMovement.created_at.getTime());
        expect(earlyMovement.qty_before).toBe(lateMovement.qty_after);
        expect(earlyMovement.qty_after).toBe(17);
        expect(earlyResult[0]!.qty_before.toString()).toBe("14");
        const ordered = await prisma.itemStockMovement.findMany({ where: { item_id: rm }, orderBy: [{ created_at: "asc" }, { id: "asc" }] });
        expect(ordered.map((row) => row.reason)).toEqual(["Setup", "Late", "Early"]);
        expect(await balances(rm)).toEqual([17]);
    });
});

describe("Data rules 2: the balance row equals the sum of the signed movements of its key", () => {
    test("Data rules 2: after a mixed batch of FG, RM, conditions, and Warehouses, every row equals its ledger sum", async () => {
        const fg = await newItem("FG");
        const rm = await newItem("RM");
        await post([entry(fg, "FG", 30), entry(fg, "FG", 5, { condition: "HOLD" }), entry(rm, "RM", 12.5)], ctx("Setup"));
        // A reject shape: one item, two keys, one posting.
        await post([entry(fg, "FG", -4), entry(fg, "FG", 4, { condition: "REJECT" })], ctx("Reject"));
        await post([entry(rm, "RM", -2.25), entry(rm, "RM", 0.75, { condition: "HOLD" })]);
        await post([entry(rm, "RM", 8, { warehouseId: warehouseB.id })]);
        await post([entry(fg, "FG", -26)]);

        const rows = await prisma.$queryRaw<Array<{ item_id: string; warehouse_id: string; stock_condition: string; qty: Prisma.Decimal; ledger: Prisma.Decimal }>>`
            SELECT b.item_id, b.warehouse_id, b.stock_condition::text AS stock_condition, b.qty,
                COALESCE((
                    SELECT SUM(CASE m.movement_type WHEN 'IN' THEN m.qty ELSE -m.qty END)
                    FROM item_stock_movements m
                    WHERE m.item_id = b.item_id AND m.warehouse_id = b.warehouse_id AND m.stock_condition = b.stock_condition
                ), 0) AS ledger
            FROM item_stock_balances b
            WHERE b.item_id IN (${fg}, ${rm})
            ORDER BY b.item_id, b.warehouse_id, b.stock_condition
        `;
        const movementKeys = await prisma.$queryRaw<Array<{ keys: number }>>`
            SELECT COUNT(*)::int AS keys FROM (
                SELECT DISTINCT item_id, warehouse_id, stock_condition FROM item_stock_movements WHERE item_id IN (${fg}, ${rm})
            ) AS moved
        `;

        expect(rows).toHaveLength(6);
        expect(movementKeys[0]!.keys).toBe(rows.length);
        for (const row of rows) expect(Number(row.qty)).toBe(Number(row.ledger));
        const byKey = new Map(rows.map((row) => [`${row.item_id}|${row.warehouse_id}|${row.stock_condition}`, Number(row.qty)]));
        expect(byKey.get(`${fg}|${warehouse.id}|GOOD`)).toBe(0);
        expect(byKey.get(`${fg}|${warehouse.id}|HOLD`)).toBe(5);
        expect(byKey.get(`${fg}|${warehouse.id}|REJECT`)).toBe(4);
        expect(byKey.get(`${rm}|${warehouse.id}|GOOD`)).toBe(10.25);
        expect(byKey.get(`${rm}|${warehouse.id}|HOLD`)).toBe(0.75);
        expect(byKey.get(`${rm}|${warehouseB.id}|GOOD`)).toBe(8);
    });
});

describe("AC3 and AB3: FG whole numbers, RM two decimals, and no tampered quantity", () => {
    test("AC3: an FG IN 2.5 is refused for its decimals, and an RM IN 2.50 posts", async () => {
        const fg = await newItem("FG");
        const rm = await newItem("RM");

        await expect(post([entry(fg, "FG", 2.5)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
        await post([entry(rm, "RM", 2.5)]);

        expect(await balances(fg)).toEqual([]);
        expect(await balances(rm)).toEqual([2.5]);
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

describe("BR12: the same key and hash return the stored movement; another hash conflicts", () => {
    test("BR12: a second request with the same key and hash replays the first; another hash is IDEMPOTENCY_CONFLICT", async () => {
        const rm = await newItem("RM");
        const key = randomUUID();
        const request = { scope: "ist-adjust", request_hash: "b".repeat(64) };

        const first = await post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));
        const replay = await post([entry(rm, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));

        expect(replay[0]!.movement_id).toBe(first[0]!.movement_id);
        expect(replay[0]!.qty_after.toString()).toBe("5");
        expect(await balances(rm)).toEqual([5]);
        expect(await movementsOf(rm)).toHaveLength(1);

        const other = { scope: "ist-adjust", request_hash: "c".repeat(64) };
        await expect(post([entry(rm, "RM", 7, { key })], ctx("Adjust", { idempotency: other })))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await balances(rm)).toEqual([5]);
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
        expect(await balances(rm)).toEqual([5]);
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
        expect(await balances(rm)).toEqual([0]);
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
        expect(await balances(rm)).toEqual([0]);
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

    test("D09: a batch that updates 50 existing rows runs the same number of statements as a batch of 5", async () => {
        const items = await Promise.all(Array.from({ length: 55 }, () => newItem("RM")));
        await post(items.map((id) => entry(id, "RM", 3)), ctx("Setup"));

        const largeStatements = await countStatements(items.slice(0, 50));
        const smallStatements = await countStatements(items.slice(50));

        expect(largeStatements).toBe(smallStatements);
        const rows = await prisma.itemStockBalance.findMany({ where: { item_id: { in: items } } });
        expect(rows).toHaveLength(55);
        expect(rows.filter((row) => Number(row.qty) === 4)).toHaveLength(55);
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
    test("readItemStockBalances returns the live row of each key and no row for a key without one", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));
        await post([entry(rm, "RM", 5)]);
        const withRow = { item_id: rm, warehouse_id: warehouse.id, stock_condition: "GOOD" as const };
        const withoutRow = { item_id: rm, warehouse_id: warehouse.id, stock_condition: "HOLD" as const };

        const found = await readItemStockBalances(prisma, [withRow, withRow, withoutRow]);

        expect(found.map((row) => ({ item_id: row.item_id, stock_condition: row.stock_condition, qty: Number(row.qty) })))
            .toEqual([{ item_id: rm, stock_condition: "GOOD", qty: 15 }]);
        expect(await readItemStockBalances(prisma, [])).toEqual([]);
    });

    test("assertItemStockCovers checks the live balance plus the deltas of the key, and writes nothing", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));
        const check = (entries: ItemStockEntry[]) => prisma.$transaction((tx) => assertItemStockCovers(tx, entries), TX);

        await expect(check([entry(rm, "RM", -11)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 10. Jumlah 11 melebihi saldo itu.",
        });
        // Two entries of one key: 10 − 6 = 4, then 4 − 5 < 0. The message names the balance before the failing entry.
        await expect(check([entry(rm, "RM", -6), entry(rm, "RM", -5)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 4. Jumlah 5 melebihi saldo itu.",
        });
        await expect(check([entry(rm, "RM", -1, { condition: "HOLD" })])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo HOLD di gudang ini 0. Jumlah 1 melebihi saldo itu.",
        });
        await check([entry(rm, "RM", -10)]);
        await check([entry(rm, "RM", -6), entry(rm, "RM", 3), entry(rm, "RM", -7)]);

        expect(await balances(rm)).toEqual([10]);
        expect(await movementsOf(rm)).toHaveLength(1);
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

    // B1-F2 (D07): the limit is 9999999999999.99, 15 significant digits, so a quantity stays exact as a JS number in the refusal details.
    test("a delta that lifts the balance above the limit is refused with STOCK_QTY_OUT_OF_RANGE", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", "9999999999999.99")], ctx("Setup"));

        await expect(post([entry(rm, "RM", "0.01")]))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });

        expect(await movementsOf(rm)).toHaveLength(1);
        expect(await balances(rm)).toEqual([9999999999999.99]);
    });

    test("B1-F2: one delta above the limit is refused with STOCK_QTY_OUT_OF_RANGE, for RM and FG, and writes nothing", async () => {
        const rm = await newItem("RM");
        const fg = await newItem("FG");

        await expect(post([entry(rm, "RM", "10000000000000")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });
        await expect(post([entry(fg, "FG", "10000000000000")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });
        await expect(post([entry(rm, "RM", "-10000000000000")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_OUT_OF_RANGE" });

        expect(await movementsOf(rm)).toEqual([]);
        expect(await movementsOf(fg)).toEqual([]);
    });

    test("a posting group reused for the same item and Warehouse is refused with STOCK_POSTING_CONFLICT", async () => {
        const rm = await newItem("RM");
        const context = ctx("Setup");
        await post([entry(rm, "RM", 5)], context);

        await expect(post([entry(rm, "RM", 3)], context))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_POSTING_CONFLICT" });

        expect(await balances(rm)).toEqual([5]);
        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("a balance row written outside the item lock makes the raw insert refuse with STOCK_POSTING_CONFLICT", async () => {
        const rm = await newItem("RM");
        const held = await holdLock(async (tx) => {
            await tx.itemStockBalance.create({
                data: { item_id: rm, item_type: "RM", warehouse_id: warehouse.id, stock_condition: "GOOD", qty: 0 },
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

    // B1-F1 (S11, T08): two postings of different items race on one (scope, key). The item locks do not serialize them,
    // so the ledger serializes them by the key and the loser answers from the committed winner, never with a raw P2002.
    test("B1-F1: a parallel posting with the same scope and key and another payload answers 409 IDEMPOTENCY_CONFLICT with one effect", async () => {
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

        await expect(pending).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await movementsOf(first)).toHaveLength(1);
        expect(await movementsOf(second)).toEqual([]);
        expect(await balances(second)).toEqual([]);
    });

    test("B1-F1: a parallel posting with the same scope, key, and payload replays the winner with one effect", async () => {
        const first = await newItem("RM");
        const second = await newItem("RM");
        const key = randomUUID();
        const request = { scope: "ist-adjust", request_hash: "d".repeat(64) };
        let winner: ItemStockPostingResult[] = [];
        const held = await holdLock(async (tx) => {
            await lockForPosting(tx, warehouse.id, [first]);
            winner = await postItemStockEntries(tx, [entry(first, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));
        });
        const pending = post([entry(second, "RM", 5, { key })], ctx("Adjust", { idempotency: request }));
        await releaseWhenWaiting(held, 1, [pending]);

        const replay = await pending;

        expect(replay[0]!.movement_id).toBe(winner[0]!.movement_id);
        expect(await movementsOf(first)).toHaveLength(1);
        expect(await movementsOf(second)).toEqual([]);
        expect(await balances(second)).toEqual([]);
    });

    test("B1-F1: the same key in another scope is not serialized and posts its own movement", async () => {
        const first = await newItem("RM");
        const second = await newItem("RM");
        const key = randomUUID();
        const held = await holdLock(async (tx) => {
            await lockForPosting(tx, warehouse.id, [first]);
            await postItemStockEntries(tx, [entry(first, "RM", 5, { key })], ctx("Adjust", {
                idempotency: { scope: "ist-adjust", request_hash: "c".repeat(64) },
            }));
        });
        try {
            const other = await post([entry(second, "RM", 5, { key })], ctx("Adjust", {
                idempotency: { scope: "ist-other", request_hash: "b".repeat(64) },
            }));
            expect(other[0]!.qty_after.toNumber()).toBe(5);
        } finally {
            await held.release();
        }

        expect(await movementsOf(second)).toHaveLength(1);
    });
});

// A reject document is an FG row, so its movements link to it through condition_document_id (data.md → Data rules 11).
async function createDocument(itemId: string, documentId: string): Promise<void> {
    await prisma.itemStockConditionDocument.create({
        data: {
            id: documentId,
            slug: `${PREFIX}cd-${documentId}`,
            document_number: `IRJ-TEST-${documentId.slice(0, 8)}`,
            operation: "RECLASSIFY",
            item_id: itemId,
            item_type: "FG",
            warehouse_id: warehouse.id,
            from_condition: "GOOD",
            to_condition: "REJECT",
            qty: 2,
            occurred_on: new Date("2026-12-02T00:00:00.000Z"),
            reason: "Test reject",
            idempotency_scope: "ist-reject",
            idempotency_key: randomUUID(),
            request_hash: "9".repeat(64),
            created_by: ACTOR,
        },
    });
}

// The reject shape of one document: GOOD goes down, REJECT goes up, both in one posting.
const rejectEntries = (itemId: string): ItemStockEntry[] => [
    entry(itemId, "FG", -2, { condition: "GOOD" }),
    entry(itemId, "FG", 2, { condition: "REJECT" }),
];

describe("S7b: a document posting links its movements to the document (Data rules 11)", () => {
    test("S7b (a): a context whose condition_document_id equals posting_group_id writes that id into both movements", async () => {
        const fg = await newItem("FG");
        await post([entry(fg, "FG", 5)], ctx("Setup"));
        const documentId = randomUUID();
        await createDocument(fg, documentId);

        await post(rejectEntries(fg), ctx("Reject", { posting_group_id: documentId, condition_document_id: documentId }));

        const linked = await prisma.itemStockMovement.findMany({ where: { item_id: fg, posting_group_id: documentId }, orderBy: { id: "asc" } });
        expect(linked.map((row) => [row.stock_condition, row.condition_document_id, row.posting_group_id])).toEqual([
            ["GOOD", documentId, documentId],
            ["REJECT", documentId, documentId],
        ]);
        expect(await balances(fg)).toEqual([3]);
    });

    test("S7b (b): a context whose two ids differ throws RangeError before any write", async () => {
        const fg = await newItem("FG");
        await post([entry(fg, "FG", 5)], ctx("Setup"));

        await expect(post(rejectEntries(fg), ctx("Reject", { posting_group_id: randomUUID(), condition_document_id: randomUUID() })))
            .rejects.toBeInstanceOf(RangeError);

        expect(await movementsOf(fg)).toHaveLength(1);
        expect(await balances(fg)).toEqual([5]);
        expect(await prisma.itemStockBalance.count({ where: { item_id: fg, stock_condition: "REJECT" } })).toBe(0);
    });

    test("S7b (c): a posting without condition_document_id leaves the column null on every movement", async () => {
        const rm = await newItem("RM");

        await post([entry(rm, "RM", 5)], ctx("Setup"));

        const rows = await prisma.itemStockMovement.findMany({ where: { item_id: rm } });
        expect(rows).toHaveLength(1);
        expect(rows.map((row) => row.condition_document_id)).toEqual([null]);
    });

    test("S7b (d): a posting with a document id and no idempotency pair is accepted", async () => {
        const fg = await newItem("FG");
        await post([entry(fg, "FG", 5)], ctx("Setup"));
        const documentId = randomUUID();
        await createDocument(fg, documentId);

        await post(rejectEntries(fg), ctx("Reject", { posting_group_id: documentId, condition_document_id: documentId }));

        const linked = await prisma.itemStockMovement.findMany({ where: { condition_document_id: documentId } });
        expect(linked).toHaveLength(2);
        expect(linked.map((row) => [row.idempotency_scope, row.idempotency_key, row.request_hash])).toEqual([
            [null, null, null],
            [null, null, null],
        ]);
        expect(await balances(fg)).toEqual([3]);
    });
});

// S7c1 reservations (flow.md → S7c1: item ledger reservations, rules 1–7; README BR50, BR53, AC107). The reservation lives on the
// GOOD balance row (reserved_qty). Every write keeps qty_after >= reserved_after, so a booked quantity is never taken out.
describe("S7c1: reservations on the GOOD balance (AC107, BR53)", () => {
    const reservationEntry = (
        itemId: string,
        itemType: ItemType,
        reserveDelta: Prisma.Decimal.Value,
        options: { condition?: StockCondition; warehouseId?: string; path?: Array<string | number> } = {},
    ): ItemStockReservationEntry => ({
        item_id: itemId,
        item_type: itemType,
        warehouse_id: options.warehouseId ?? warehouse.id,
        stock_condition: options.condition ?? "GOOD",
        reserve_delta: reserveDelta,
        path: options.path,
    });

    async function reserve(entries: ItemStockReservationEntry[]): Promise<ItemStockReservationResult[]> {
        return prisma.$transaction(async (tx) => {
            await lockForPosting(tx, entries[0]!.warehouse_id!, entries.map((row) => row.item_id));
            return changeItemStockReservations(tx, entries);
        }, TX);
    }

    // The qty and reserved_qty of every balance row of the item at the test Warehouse, by condition.
    async function rowsOf(itemId: string): Promise<Array<{ condition: StockCondition; qty: number; reserved: number }>> {
        const rows = await prisma.itemStockBalance.findMany({ where: { item_id: itemId, warehouse_id: warehouse.id }, orderBy: { stock_condition: "asc" } });
        return rows.map((row) => ({ condition: row.stock_condition, qty: Number(row.qty), reserved: Number(row.reserved_qty) }));
    }

    async function stocked(type: ItemType, qty: number): Promise<string> {
        const item = await newItem(type);
        await post([entry(item, type, qty)], ctx("Setup"));
        return item;
    }

    test("AC107: a reservation of 8 on GOOD 10 writes reserved_qty 8 and no movement", async () => {
        const rm = await stocked("RM", 10);

        const [result] = await reserve([reservationEntry(rm, "RM", 8)]);

        expect(result!.reserved_before.toString()).toBe("0");
        expect(result!.reserved_after.toString()).toBe("8");
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 8 }]);
        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("AC107: with GOOD 10 and Dipesan 8, an OUT 3 is refused with details; OUT 2 succeeds", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        const refused = post([{ ...entry(rm, "RM", -3), path: ["items", 0, "qty"] }]);
        await expect(refused).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            details: [{
                path: ["items", 0, "qty"],
                item_id: rm,
                warehouse_id: warehouse.id,
                stock_condition: "GOOD",
                on_hand_qty: 10,
                reserved_qty: 8,
                available_qty: 2,
            }],
        });
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 8 }]);

        await post([entry(rm, "RM", -2)]);

        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 8, reserved: 8 }]);
        expect((await movementsOf(rm)).at(-1)).toMatchObject({ movement_type: "OUT", qty: 2, qty_before: 10, qty_after: 8 });
    });

    test("B1-F2: a refusal at the balance limit has every details value equal to its stored Decimal", async () => {
        const rm = await stocked("RM", 0.01);
        // 9999999999999.98 more brings the balance to the limit; the booking of 1234567890123.45 leaves Tersedia 8765432109876.54.
        await post([entry(rm, "RM", "9999999999999.98")]);
        await reserve([reservationEntry(rm, "RM", "1234567890123.45")]);

        const error = await post([entry(rm, "RM", "-9999999999999.99")]).catch((reason: unknown) => reason);

        const row = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: rm, warehouse_id: warehouse.id, stock_condition: "GOOD" } });
        const [detail] = (error as { details: Array<{ on_hand_qty: number; reserved_qty: number; available_qty: number }> }).details;
        expect(error).toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(row.qty.toString()).toBe("9999999999999.99");
        expect(row.reserved_qty.toString()).toBe("1234567890123.45");
        expect(String(detail!.on_hand_qty)).toBe(row.qty.toString());
        expect(String(detail!.reserved_qty)).toBe(row.reserved_qty.toString());
        expect(String(detail!.available_qty)).toBe(row.qty.minus(row.reserved_qty).toString());
        expect(row.qty.minus(row.reserved_qty).toString()).toBe("8765432109876.54");
    });

    test("an OUT of a key without a reservation keeps the old message and has Tersedia equal to the balance", async () => {
        const rm = await stocked("RM", 10);

        await expect(post([entry(rm, "RM", -11)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di gudang ini 10. Jumlah 11 melebihi saldo itu.",
            details: [{ on_hand_qty: 10, reserved_qty: 0, available_qty: 10 }],
        });
    });

    test("the message of an OUT that hits a reservation names Tersedia, not the whole balance", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        await expect(post([entry(rm, "RM", -3)])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Tersedia GOOD di gudang ini 2. Jumlah 3 melebihi stok yang tersedia.",
        });
    });

    test("the details hold one object per refused entry, with the path of its request line", async () => {
        const first = await stocked("RM", 10);
        const second = await stocked("RM", 5);
        await reserve([reservationEntry(first, "RM", 8)]);

        const refused = post([
            { ...entry(first, "RM", -3), path: ["items", 0, "qty"] },
            { ...entry(second, "RM", -1), path: ["items", 1, "qty"] },
            { ...entry(second, "RM", -9), path: ["items", 2, "qty"] },
        ]);

        const error = await refused.then(() => null, (err: unknown) => err as { details: Array<{ item_id: string; path: unknown }> });
        const lines = (error?.details ?? []).map((row) => ({ item_id: row.item_id, path: row.path }));
        expect(lines).toHaveLength(2);
        expect(lines).toContainEqual({ item_id: first, path: ["items", 0, "qty"] });
        expect(lines).toContainEqual({ item_id: second, path: ["items", 2, "qty"] });
        expect(await balances(first)).toEqual([10]);
        expect(await balances(second)).toEqual([5]);
    });

    test("a reservation above Tersedia is refused whole and writes nothing", async () => {
        const rm = await stocked("RM", 10);
        const other = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        await expect(reserve([reservationEntry(other, "RM", 4), { ...reservationEntry(rm, "RM", 3), path: ["items", 1, "qty"] }]))
            .rejects.toMatchObject({
                statusCode: 400,
                code: "STOCK_INSUFFICIENT",
                details: [{ path: ["items", 1, "qty"], on_hand_qty: 10, reserved_qty: 8, available_qty: 2 }],
            });

        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 8 }]);
        expect(await rowsOf(other)).toEqual([{ condition: "GOOD", qty: 10, reserved: 0 }]);
        await reserve([reservationEntry(rm, "RM", 2)]);
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 10 }]);
    });

    test("a reservation on a key without a row means Tersedia 0 and is refused", async () => {
        const rm = await newItem("RM");

        await expect(reserve([reservationEntry(rm, "RM", 1)])).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            details: [{ on_hand_qty: 0, reserved_qty: 0, available_qty: 0 }],
        });

        expect(await rowsOf(rm)).toEqual([]);
    });

    test("a release lowers reserved_qty; a release above the reservation is refused", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        await reserve([reservationEntry(rm, "RM", -3)]);
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 5 }]);

        await expect(reserve([reservationEntry(rm, "RM", -6)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 5 }]);
        await reserve([reservationEntry(rm, "RM", -5)]);
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 0 }]);
        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("two entries of one key in one call add up before the refusal", async () => {
        const rm = await stocked("RM", 10);

        await expect(reserve([reservationEntry(rm, "RM", 6), reservationEntry(rm, "RM", 5)])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 0 }]);

        await reserve([reservationEntry(rm, "RM", 6), reservationEntry(rm, "RM", -2), reservationEntry(rm, "RM", 5)]);
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 9 }]);
    });

    test("an FG reservation is a whole number and an RM reservation has two decimals", async () => {
        const fg = await stocked("FG", 10);
        const rm = await stocked("RM", 10);

        await expect(reserve([reservationEntry(fg, "FG", "1.5")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
        await expect(reserve([reservationEntry(rm, "RM", "0.001")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });
        await expect(reserve([reservationEntry(rm, "RM", 0)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });

        await reserve([reservationEntry(rm, "RM", "2.25")]);
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 2.25 }]);
    });

    test("a reservation on HOLD is a programming error and writes nothing", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 5, { condition: "HOLD" })], ctx("Setup"));

        const failure = await reserve([reservationEntry(rm, "RM", 1, { condition: "HOLD" })]).catch((err: unknown) => err);

        expect(failure).toBeInstanceOf(RangeError);
        expect((failure as Error).message).toBe("A HOLD entry cannot change a reservation");
        expect(await rowsOf(rm)).toEqual([{ condition: "HOLD", qty: 5, reserved: 0 }]);
    });

    test("a reservation at a Warehouse that is not STANDARD is refused", async () => {
        const rm = await stocked("RM", 10);
        const qc = await ensureQcWarehouse();
        await post([entry(rm, "RM", 4, { warehouseId: qc.id })], ctx("Setup"));

        await expect(reserve([reservationEntry(rm, "RM", 1, { warehouseId: qc.id })])).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_LOCATION_INVALID",
        });

        const row = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: rm, warehouse_id: qc.id } });
        expect(Number(row.reserved_qty)).toBe(0);
    });

    test("a reservation of a trashed item or a missing Warehouse is refused like a posting", async () => {
        const rm = await stocked("RM", 10);
        await prisma.item.update({ where: { id: rm }, data: { deleted_at: new Date() } });

        await expect(reserve([reservationEntry(rm, "RM", 1)])).rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
        await expect(reserve([reservationEntry(rm, "RM", 1, { warehouseId: randomUUID() })])).rejects.toMatchObject({
            statusCode: 404,
            code: "STOCK_LOCATION_NOT_FOUND",
        });
    });

    test("Send: an OUT 5 with consumes_reservation and reserve_delta -8 releases the whole line and writes one movement", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        const [sent] = await post([{ ...entry(rm, "RM", -5), reserve_delta: -8, consumes_reservation: true }], ctx("Send"));

        expect(sent!.qty_before.toString()).toBe("10");
        expect(sent!.qty_after.toString()).toBe("5");
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 5, reserved: 0 }]);
        const movements = await movementsOf(rm);
        expect(movements).toHaveLength(2);
        expect(movements.at(-1)).toMatchObject({ movement_type: "OUT", qty: 5, qty_before: 10, qty_after: 5 });
    });

    test("Send: a release smaller than the OUT must still keep qty_after >= reserved_after", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        // OUT 6 with a release of 3 leaves qty 4 below reserved 5.
        await expect(post([{ ...entry(rm, "RM", -6), reserve_delta: -3, consumes_reservation: true }])).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
        });
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 8 }]);

        // OUT 5 with a release of 3 leaves qty 5 and reserved 5: allowed.
        await post([{ ...entry(rm, "RM", -5), reserve_delta: -3, consumes_reservation: true }]);
        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 5, reserved: 5 }]);
    });

    test("a negative reserve_delta without consumes_reservation, and the flag without a release, are programming errors", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        await expect(post([{ ...entry(rm, "RM", -1), reserve_delta: -1 }])).rejects.toBeInstanceOf(RangeError);
        await expect(post([{ ...entry(rm, "RM", -1), consumes_reservation: true }])).rejects.toBeInstanceOf(RangeError);
        await expect(post([{ ...entry(rm, "RM", 1), reserve_delta: -1, consumes_reservation: true }])).rejects.toBeInstanceOf(RangeError);

        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 8 }]);
    });

    test("an IN with a reserve_delta posts the qty and the reservation in one write", async () => {
        const rm = await newItem("RM");

        await post([{ ...entry(rm, "RM", 6), reserve_delta: 4 }], ctx("Setup"));

        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 6, reserved: 4 }]);
        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("readItemStockBalances returns reserved_qty of each key", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);

        const [row] = await readItemStockBalances(prisma, [{ item_id: rm, warehouse_id: warehouse.id, stock_condition: "GOOD" }]);

        expect({ qty: Number(row!.qty), reserved: Number(row!.reserved_qty) }).toEqual({ qty: 10, reserved: 8 });
    });

    test("assertItemStockCovers refuses an OUT that takes booked stock, with the same details", async () => {
        const rm = await stocked("RM", 10);
        await reserve([reservationEntry(rm, "RM", 8)]);
        const check = (entries: ItemStockEntry[]) => prisma.$transaction((tx) => assertItemStockCovers(tx, entries), TX);

        await expect(check([entry(rm, "RM", -3)])).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            details: [{ on_hand_qty: 10, reserved_qty: 8, available_qty: 2 }],
        });
        await check([entry(rm, "RM", -2)]);
        // A REJECT in of the same key set never lifts the GOOD booking: a GOOD IN does.
        await check([entry(rm, "RM", -3), entry(rm, "RM", 1)]);

        expect(await rowsOf(rm)).toEqual([{ condition: "GOOD", qty: 10, reserved: 8 }]);
    });

    test("a reject-style pair (GOOD out, REJECT in) of booked GOOD is refused whole", async () => {
        const fg = await stocked("FG", 10);
        await reserve([reservationEntry(fg, "FG", 8)]);

        const pair = (qty: number) => [entry(fg, "FG", -qty, { condition: "GOOD" }), entry(fg, "FG", qty, { condition: "REJECT" })];

        await expect(post(pair(3))).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        await post(pair(2));

        expect(await rowsOf(fg)).toEqual([
            { condition: "GOOD", qty: 8, reserved: 8 },
            { condition: "REJECT", qty: 2, reserved: 0 },
        ]);
    });
});

// T14 F5: a key whose on-hand is below Dipesan (a shortage, as S7c2 can leave it) refuses a change that makes the shortage
// grow, and never refuses a release. The state is built with a direct balance update, as no S7c1 posting can create it.
describe("T14 F5: a release is never refused for a shortage", () => {
    async function shortage(): Promise<string> {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 10)], ctx("Setup"));
        await prisma.$transaction(async (tx) => {
            await lockForPosting(tx, warehouse.id, [rm]);
            await changeItemStockReservations(tx, [{ item_id: rm, item_type: "RM", warehouse_id: warehouse.id, stock_condition: "GOOD", reserve_delta: 10 }]);
        }, TX);
        await prisma.itemStockBalance.updateMany({ where: { item_id: rm, warehouse_id: warehouse.id, stock_condition: "GOOD" }, data: { qty: 3 } });
        return rm;
    }
    const release = (rm: string, qty: number) => prisma.$transaction(async (tx) => {
        await lockForPosting(tx, warehouse.id, [rm]);
        return changeItemStockReservations(tx, [{ item_id: rm, item_type: "RM", warehouse_id: warehouse.id, stock_condition: "GOOD", reserve_delta: -qty }]);
    }, TX);
    const stateOf = async (rm: string) => {
        const row = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: rm, warehouse_id: warehouse.id, stock_condition: "GOOD" } });
        return { qty: Number(row.qty), reserved: Number(row.reserved_qty) };
    };

    test("on hand 3 and Dipesan 10: a release of 4 passes and a release of 10 passes", async () => {
        const rm = await shortage();
        await release(rm, 4);
        expect(await stateOf(rm)).toEqual({ qty: 3, reserved: 6 });
        const rest = await shortage();
        await release(rest, 10);
        expect(await stateOf(rest)).toEqual({ qty: 3, reserved: 0 });
    });

    test("on hand 3 and Dipesan 10: a reservation of +1 and an OUT of 1 make the shortage grow and are refused", async () => {
        const rm = await shortage();
        const reserveMore = prisma.$transaction(async (tx) => {
            await lockForPosting(tx, warehouse.id, [rm]);
            return changeItemStockReservations(tx, [{ item_id: rm, item_type: "RM", warehouse_id: warehouse.id, stock_condition: "GOOD", reserve_delta: 1 }]);
        }, TX);
        await expect(reserveMore).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        await expect(post([entry(rm, "RM", -1)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await stateOf(rm)).toEqual({ qty: 3, reserved: 10 });
    });

    test("a Send remainder passes: OUT 2 that consumes 4 of the reservation never grows the shortage", async () => {
        const rm = await shortage();
        await post([{ ...entry(rm, "RM", -2), reserve_delta: -4, consumes_reservation: true }]);
        expect(await stateOf(rm)).toEqual({ qty: 1, reserved: 6 });
    });
});


// S7c2 (flow.md → S7c2 Entries; README BR8, AC9): the freeze check and the opname entry point.
describe("S7c2: freeze of an active opname", () => {
    const frozen = { id: "" };
    const open = { id: "" };
    const OPNAME = { warehouseId: "", pjId: TEST_SUPERADMIN_ID };

    beforeAll(async () => {
        frozen.id = (await prisma.warehouse.create({ data: { slug: `${PREFIX}gdg-frozen`, name: "IST Gudang Beku", type: ["FINISH_GOODS", "RAW_MATERIAL"] } })).id;
        open.id = (await prisma.warehouse.create({ data: { slug: `${PREFIX}gdg-open`, name: "IST Gudang Bebas", type: ["FINISH_GOODS", "RAW_MATERIAL"] } })).id;
        OPNAME.warehouseId = frozen.id;
    });

    // One active opname per Warehouse: every test removes its opname rows, then the next test starts clean.
    async function resetOpnames(): Promise<void> {
        await cleanupOpnames(PREFIX);
    }

    const postAt = (warehouseId: string, itemId: string, itemType: ItemType, delta: number, extra: Partial<ItemStockEntry> = {}, context: ItemStockContext = ctx()) =>
        post([{ ...entry(itemId, itemType, delta, { warehouseId }), ...extra }], context);

    const rowOf = (itemId: string, warehouseId: string) =>
        prisma.itemStockBalance.findFirst({ where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" } });
    const movementCount = (itemId: string) => prisma.itemStockMovement.count({ where: { item_id: itemId } });

    test("AC9: an entry at a Warehouse with an ITEM opname in COUNTING, COUNTED, or WAITING_APPROVAL answers 409 and changes nothing", async () => {
        await resetOpnames();
        const item = await newItem("FG");
        await postAt(frozen.id, item, "FG", 10);
        const opname = await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        for (const status of ["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await expect(postAt(frozen.id, item, "FG", 3)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
            await expect(postAt(frozen.id, item, "FG", -3)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        }

        expect(Number((await rowOf(item, frozen.id))!.qty)).toBe(10);
        expect(await movementCount(item)).toBe(1);
        await resetOpnames();
    });

    test("the same entry at another Warehouse passes, and a PLANNED, POSTED, or CANCELLED opname does not freeze", async () => {
        await resetOpnames();
        const item = await newItem("FG");
        const opname = await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        await postAt(open.id, item, "FG", 4);
        for (const status of ["PLANNED", "POSTED", "CANCELLED"] as const) {
            await prisma.stockOpname.update({ where: { id: opname.id }, data: { status } });
            await postAt(frozen.id, item, "FG", 1);
        }

        expect(Number((await rowOf(item, open.id))!.qty)).toBe(4);
        expect(Number((await rowOf(item, frozen.id))!.qty)).toBe(3);
        await resetOpnames();
    });

    test("a LEGACY opname freezes the item ledger too (BR8: any domain)", async () => {
        await resetOpnames();
        const item = await newItem("RM");
        await createLegacyPlanRow({ warehouseId: frozen.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(postAt(frozen.id, item, "RM", 2)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await rowOf(item, frozen.id)).toBeNull();
        await resetOpnames();
    });

    test("the message names the Warehouse and the opname number", async () => {
        await resetOpnames();
        const item = await newItem("FG");
        const opname = await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        await expect(postAt(frozen.id, item, "FG", 1)).rejects.toMatchObject({
            message: expect.stringContaining(opname.document_number),
        });
        await expect(postAt(frozen.id, item, "FG", 1)).rejects.toMatchObject({ message: expect.stringContaining("IST Gudang Beku") });
        await resetOpnames();
    });

    test("a mixed posting is refused whole when one entry is at a frozen Warehouse", async () => {
        await resetOpnames();
        const item = await newItem("FG");
        await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        const mixed = prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, open.id);
            await lockItemStockWarehouse(tx, frozen.id);
            await lockItemStockItems(tx, [item]);
            return postItemStockEntries(tx, [entry(item, "FG", 1, { warehouseId: open.id }), entry(item, "FG", 1, { warehouseId: frozen.id })], ctx());
        }, TX);

        await expect(mixed).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        expect(await movementCount(item)).toBe(0);
        await resetOpnames();
    });

    test("a Send entry (consumes_reservation) changes qty and is refused", async () => {
        await resetOpnames();
        const item = await newItem("FG");
        await postAt(frozen.id, item, "FG", 10);
        await prisma.$transaction(async (tx) => {
            await lockForPosting(tx, frozen.id, [item]);
            await changeItemStockReservations(tx, [{ item_id: item, item_type: "FG", warehouse_id: frozen.id, stock_condition: "GOOD", reserve_delta: 4 }]);
        }, TX);
        await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        await expect(postAt(frozen.id, item, "FG", -4, { reserve_delta: -4, consumes_reservation: true })).rejects.toMatchObject({
            statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN",
        });

        const row = (await rowOf(item, frozen.id))!;
        expect({ qty: Number(row.qty), reserved: Number(row.reserved_qty) }).toEqual({ qty: 10, reserved: 4 });
        await resetOpnames();
    });

    test("a stored replay returns its result under a freeze, and a new key at the same Warehouse is refused", async () => {
        await resetOpnames();
        const item = await newItem("FG");
        const key = randomUUID();
        const idempotency = { scope: "ist-freeze-replay", request_hash: "a".repeat(64) };
        const first = await postAt(frozen.id, item, "FG", 5, { idempotency_key: key }, ctx("Adjust", { idempotency }));
        await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        const replay = await postAt(frozen.id, item, "FG", 5, { idempotency_key: key }, ctx("Adjust", { idempotency }));
        await expect(postAt(frozen.id, item, "FG", 5, { idempotency_key: randomUUID() }, ctx("Adjust", { idempotency }))).rejects.toMatchObject({
            statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN",
        });

        expect(replay[0]!.movement_id).toBe(first[0]!.movement_id);
        expect(await movementCount(item)).toBe(1);
        await resetOpnames();
    });

    test("a reservation entry that raises reserved_qty is refused; a release-only entry passes", async () => {
        await resetOpnames();
        const item = await newItem("FG");
        await postAt(frozen.id, item, "FG", 10);
        const reserve = (reserveDelta: number) => prisma.$transaction(async (tx) => {
            await lockForPosting(tx, frozen.id, [item]);
            return changeItemStockReservations(tx, [{ item_id: item, item_type: "FG", warehouse_id: frozen.id, stock_condition: "GOOD", reserve_delta: reserveDelta }]);
        }, TX);
        await reserve(4);
        await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        await expect(reserve(1)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
        const released = await reserve(-3);

        expect(released[0]).toMatchObject({ reserved_before: expect.anything() });
        expect(Number(released[0]!.reserved_after)).toBe(1);
        const row = (await rowOf(item, frozen.id))!;
        expect({ qty: Number(row.qty), reserved: Number(row.reserved_qty) }).toEqual({ qty: 10, reserved: 1 });
        await resetOpnames();
    });
});

describe("S7c2: opname entry point (postItemStockOpname)", () => {
    const wh = { id: "" };
    const otherWh = { id: "" };

    beforeAll(async () => {
        wh.id = (await prisma.warehouse.create({ data: { slug: `${PREFIX}gdg-opname`, name: "IST Gudang Opname", type: ["FINISH_GOODS", "RAW_MATERIAL"] } })).id;
        otherWh.id = (await prisma.warehouse.create({ data: { slug: `${PREFIX}gdg-opname2`, name: "IST Gudang Opname 2", type: ["FINISH_GOODS", "RAW_MATERIAL"] } })).id;
    });

    const seed = async (itemId: string, itemType: ItemType, qty: number) => {
        await post([entry(itemId, itemType, qty, { warehouseId: wh.id })]);
    };
    const opnameFor = (warehouseId: string, status: "PLANNED" | "COUNTING" | "COUNTED" | "WAITING_APPROVAL" | "POSTED" | "CANCELLED" = "COUNTED") =>
        createItemOpnameRow({ warehouseId, pjId: TEST_SUPERADMIN_ID, status });
    const opnameEntry = (itemId: string, itemType: ItemType, delta: number, warehouseId = wh.id) =>
        ({ item_id: itemId, item_type: itemType, warehouse_id: warehouseId, stock_condition: "GOOD", delta }) as const;
    const postOpname = (opnameId: string, entries: ReturnType<typeof opnameEntry>[], warehouseId = wh.id) =>
        prisma.$transaction(async (tx) => {
            await lockForPosting(tx, warehouseId, entries.map((row) => row.item_id));
            return postItemStockOpname(tx, opnameId, [...entries], { actor: ACTOR, reason: "Stock Opname uji" });
        }, TX);
    const stateOf = async (itemId: string) => {
        const row = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId, warehouse_id: wh.id, stock_condition: "GOOD" } });
        return { qty: Number(row.qty), reserved: Number(row.reserved_qty) };
    };

    test("posts counted minus system as GOOD movements that carry the opname id, and passes its own freeze", async () => {
        await cleanupOpnames(PREFIX);
        const down = await newItem("FG");
        const up = await newItem("RM");
        await seed(down, "FG", 10);
        await seed(up, "RM", 2.5);
        const opname = await opnameFor(wh.id);

        const results = await postOpname(opname.id, [opnameEntry(down, "FG", -3), opnameEntry(up, "RM", 1.25)]);

        expect(results.map((row) => [Number(row.qty_before), Number(row.qty_after)])).toEqual([[10, 7], [2.5, 3.75]]);
        const movements = await prisma.itemStockMovement.findMany({ where: { stock_opname_id: opname.id }, orderBy: { id: "asc" } });
        expect(movements).toHaveLength(2);
        expect(movements.map((row) => [row.item_id, row.movement_type, Number(row.qty), row.stock_condition])).toEqual([
            [down, "OUT", 3, "GOOD"],
            [up, "IN", 1.25, "GOOD"],
        ]);
        expect(movements.every((row) => row.posting_group_id === opname.id && row.actor === ACTOR && row.condition_document_id === null && row.stock_transfer_id === null)).toBe(true);
        expect(await stateOf(down)).toEqual({ qty: 7, reserved: 0 });
        await cleanupOpnames(PREFIX);
    });

    test("may leave qty below reserved_qty and keeps reserved_qty (a shortage)", async () => {
        await cleanupOpnames(PREFIX);
        const item = await newItem("FG");
        await seed(item, "FG", 10);
        await prisma.$transaction(async (tx) => {
            await lockForPosting(tx, wh.id, [item]);
            await changeItemStockReservations(tx, [{ item_id: item, item_type: "FG", warehouse_id: wh.id, stock_condition: "GOOD", reserve_delta: 8 }]);
        }, TX);
        const opname = await opnameFor(wh.id);

        await postOpname(opname.id, [opnameEntry(item, "FG", -6)]);

        expect(await stateOf(item)).toEqual({ qty: 4, reserved: 8 });
        await cleanupOpnames(PREFIX);
    });

    test("still refuses a negative balance and keeps the column range", async () => {
        await cleanupOpnames(PREFIX);
        const item = await newItem("FG");
        await seed(item, "FG", 2);
        const opname = await opnameFor(wh.id);

        await expect(postOpname(opname.id, [opnameEntry(item, "FG", -3)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        await expect(postOpname(opname.id, [opnameEntry(item, "FG", 1.5)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_QTY_INVALID" });

        expect(await stateOf(item)).toEqual({ qty: 2, reserved: 0 });
        expect(await prisma.itemStockMovement.count({ where: { stock_opname_id: opname.id } })).toBe(0);
        await cleanupOpnames(PREFIX);
    });

    test("refuses an unknown opname id, an opname of another Warehouse, an inactive opname, and a LEGACY opname", async () => {
        await cleanupOpnames(PREFIX);
        const item = await newItem("FG");
        await seed(item, "FG", 10);
        const otherActive = await opnameFor(otherWh.id, "COUNTING");
        const legacy = await createLegacyPlanRow({ warehouseId: wh.id, pjId: TEST_SUPERADMIN_ID, status: "COUNTED" });

        await expect(postOpname(randomUUID(), [opnameEntry(item, "FG", -1)])).rejects.toMatchObject({ statusCode: 404 });
        await expect(postOpname(otherActive.id, [opnameEntry(item, "FG", -1)])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
        await expect(postOpname(legacy.id, [opnameEntry(item, "FG", -1)])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
        await prisma.stockOpname.delete({ where: { id: legacy.id } });
        for (const status of ["PLANNED", "POSTED", "CANCELLED"] as const) {
            const inactive = await opnameFor(wh.id, status);
            await expect(postOpname(inactive.id, [opnameEntry(item, "FG", -1)])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_OPNAME_STATUS_CONFLICT" });
            await prisma.stockOpname.delete({ where: { id: inactive.id } });
        }

        expect(await stateOf(item)).toEqual({ qty: 10, reserved: 0 });
        await cleanupOpnames(PREFIX);
    });

    test("a second post of the same opname id is refused by the posting group key and changes nothing", async () => {
        await cleanupOpnames(PREFIX);
        const item = await newItem("FG");
        await seed(item, "FG", 10);
        const opname = await opnameFor(wh.id);
        await postOpname(opname.id, [opnameEntry(item, "FG", -2)]);

        await expect(postOpname(opname.id, [opnameEntry(item, "FG", -2)])).rejects.toMatchObject({ statusCode: 409, code: "STOCK_POSTING_CONFLICT" });

        expect(await stateOf(item)).toEqual({ qty: 8, reserved: 0 });
        await cleanupOpnames(PREFIX);
    });

    test("refuses a missing or trashed item like the generic posting", async () => {
        await cleanupOpnames(PREFIX);
        const item = await newItem("FG");
        await seed(item, "FG", 10);
        const opname = await opnameFor(wh.id);
        await prisma.item.update({ where: { id: item }, data: { deleted_at: new Date() } });

        await expect(postOpname(opname.id, [opnameEntry(item, "FG", -1)])).rejects.toMatchObject({ statusCode: 404, code: "STOCK_ITEM_NOT_FOUND" });
        await cleanupOpnames(PREFIX);
    });
});

// T7 (ADR 0027 D5, BR72): REJECT and RETURN reservations, Sisa per key, and the outlet return and disposal links.
describe("T7: REJECT and RETURN reservations, Sisa, and the document links", () => {
    const reservationOf = (
        itemId: string,
        itemType: ItemType,
        reserveDelta: Prisma.Decimal.Value,
        condition: StockCondition,
    ): ItemStockReservationEntry => ({
        item_id: itemId,
        item_type: itemType,
        warehouse_id: warehouse.id,
        stock_condition: condition,
        reserve_delta: reserveDelta,
    });

    async function reserve(entries: ItemStockReservationEntry[]): Promise<ItemStockReservationResult[]> {
        return prisma.$transaction(async (tx) => {
            await lockForPosting(tx, entries[0]!.warehouse_id!, entries.map((row) => row.item_id));
            return changeItemStockReservations(tx, entries);
        }, TX);
    }

    async function stateOf(itemId: string, condition: StockCondition): Promise<{ qty: number; reserved: number }> {
        const row = await prisma.itemStockBalance.findFirstOrThrow({
            where: { item_id: itemId, warehouse_id: warehouse.id, stock_condition: condition },
        });
        return { qty: Number(row.qty), reserved: Number(row.reserved_qty) };
    }

    // A minimal posted outlet return header (one line is not needed for the link). Its outlet and header are removed by removeOutletReturn.
    async function insertOutletReturn(): Promise<{ id: string; outletId: string; postingGroupId: string }> {
        const suffix = randomUUID().slice(0, 8);
        const outlet = await prisma.outlet.create({
            data: { slug: `${PREFIX}out-${suffix}`, code: `${PREFIX}${suffix}`, name: `${PREFIX}Outlet ${suffix}` },
        });
        const postingGroupId = randomUUID();
        const header = await prisma.itemStockOutletReturn.create({
            data: {
                slug: `${PREFIX}or-${suffix}`,
                document_number: `IST-OR-${suffix}`,
                warehouse_id: warehouse.id,
                outlet_id: outlet.id,
                occurred_on: new Date("2026-12-05"),
                reason: "Setup",
                posting_group_id: postingGroupId,
                idempotency_scope: `${PREFIX}scope`,
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: ACTOR,
            },
        });
        return { id: header.id, outletId: outlet.id, postingGroupId };
    }

    async function removeOutletReturn(header: { id: string; outletId: string }): Promise<void> {
        await prisma.itemStockMovement.deleteMany({ where: { outlet_return_id: header.id } });
        await prisma.itemStockOutletReturn.delete({ where: { id: header.id } });
        await prisma.outlet.delete({ where: { id: header.outletId } });
    }

    // A minimal disposal header in WAITING_APPROVAL (the default status). It is removed by removeDisposal.
    async function insertDisposal(): Promise<string> {
        const suffix = randomUUID().slice(0, 8);
        const disposal = await prisma.itemStockDisposal.create({
            data: {
                slug: `${PREFIX}dp-${suffix}`,
                document_number: `IST-DP-${suffix}`,
                warehouse_id: warehouse.id,
                occurred_on: new Date("2026-12-05"),
                reason: "Setup",
                idempotency_scope: `${PREFIX}scope`,
                idempotency_key: randomUUID(),
                request_hash: "0".repeat(64),
                created_by: ACTOR,
            },
        });
        return disposal.id;
    }

    async function removeDisposal(id: string): Promise<void> {
        await prisma.itemStockMovement.deleteMany({ where: { disposal_id: id } });
        await prisma.itemStockDisposal.delete({ where: { id } });
    }

    test("a REJECT reservation of 3 on REJECT 5 moves reserved_qty to 3 and writes no movement", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 5, { condition: "REJECT" })], ctx("Setup"));

        const [result] = await reserve([reservationOf(rm, "RM", 3, "REJECT")]);

        expect(result!.reserved_after.toString()).toBe("3");
        expect(await stateOf(rm, "REJECT")).toEqual({ qty: 5, reserved: 3 });
        expect(await movementsOf(rm)).toHaveLength(1);
    });

    test("a RETURN reservation of 2 on RETURN 4 moves reserved_qty to 2 and writes no movement", async () => {
        const fg = await newItem("FG");
        await post([entry(fg, "FG", 4, { condition: "RETURN" })], ctx("Setup"));

        const [result] = await reserve([reservationOf(fg, "FG", 2, "RETURN")]);

        expect(result!.reserved_after.toString()).toBe("2");
        expect(await stateOf(fg, "RETURN")).toEqual({ qty: 4, reserved: 2 });
        expect(await movementsOf(fg)).toHaveLength(1);
    });

    test("an OUT 3 of REJECT 5 with Dipesan 3 is refused with Sisa 2; an OUT 2 passes", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 5, { condition: "REJECT" })], ctx("Setup"));
        await reserve([reservationOf(rm, "RM", 3, "REJECT")]);

        await expect(post([entry(rm, "RM", -3, { condition: "REJECT" })], ctx("Reject"))).rejects.toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            details: [expect.objectContaining({ stock_condition: "REJECT", on_hand_qty: 5, reserved_qty: 3, available_qty: 2 })],
        });
        expect(await stateOf(rm, "REJECT")).toEqual({ qty: 5, reserved: 3 });

        await post([entry(rm, "RM", -2, { condition: "REJECT" })], ctx("Reject"));

        expect(await stateOf(rm, "REJECT")).toEqual({ qty: 3, reserved: 3 });
    });

    test("an entry posted with outlet_return_id writes that id on its movement", async () => {
        const fg = await newItem("FG");
        const header = await insertOutletReturn();
        try {
            await post([entry(fg, "FG", 2, { condition: "RETURN" })], ctx("Return", {
                posting_group_id: header.postingGroupId,
                outlet_return_id: header.id,
            }));

            const [row] = await prisma.itemStockMovement.findMany({ where: { item_id: fg } });
            expect(row!.outlet_return_id).toBe(header.id);
            expect(row!.disposal_id).toBeNull();
        } finally {
            await removeOutletReturn(header);
        }
    });

    test("an entry posted with disposal_id writes that id on its movement", async () => {
        const rm = await newItem("RM");
        await post([entry(rm, "RM", 5, { condition: "REJECT" })], ctx("Setup"));
        const disposalId = await insertDisposal();
        try {
            await post([entry(rm, "RM", -1, { condition: "REJECT" })], ctx("Dispose", { disposal_id: disposalId }));

            const [row] = await prisma.itemStockMovement.findMany({ where: { item_id: rm, disposal_id: disposalId } });
            expect(row!.disposal_id).toBe(disposalId);
            expect(row!.outlet_return_id).toBeNull();
        } finally {
            await removeDisposal(disposalId);
        }
    });

    // A minimal posted sales import header with one outlet (S7g). The header, the outlet row, and the outlet are removed by removeSalesImport.
    async function insertSalesImport(): Promise<{ id: string; outletId: string }> {
        const suffix = randomUUID().slice(0, 8);
        const outlet = await prisma.outlet.create({
            data: { slug: `${PREFIX}osi-${suffix}`, code: `${PREFIX}${suffix}`, name: `${PREFIX}Outlet ${suffix}` },
        });
        const header = await prisma.itemStockSalesImport.create({
            data: {
                id: randomUUID(),
                slug: `${PREFIX}si-${suffix}`,
                document_number: `IST-IPO-${suffix}`,
                sales_date: new Date("2026-12-05"),
                original_filename: "sales.csv",
                outlet_count: 1,
                line_count: 2,
                sales_qty: 3,
                customer_return_qty: 0,
                created_by: ACTOR,
                posted_at: new Date(),
            },
        });
        return { id: header.id, outletId: outlet.id };
    }

    async function removeSalesImport(header: { id: string; outletId: string }): Promise<void> {
        await prisma.itemStockMovement.deleteMany({ where: { outlet_id: header.outletId } });
        await prisma.itemStockBalance.deleteMany({ where: { outlet_id: header.outletId } });
        await prisma.itemStockSalesImport.delete({ where: { id: header.id } });
        await prisma.outlet.delete({ where: { id: header.outletId } });
    }

    const salesEntry = (itemId: string, outletId: string, delta: number, condition: StockCondition = "GOOD"): ItemStockEntry => ({
        item_id: itemId,
        item_type: "FG",
        outlet_id: outletId,
        stock_condition: condition,
        delta,
    });

    // The S7g lock order: outlets FOR SHARE, then items FOR UPDATE, then the ledger.
    async function postAtOutlet(entries: ItemStockEntry[], context: ItemStockContext): Promise<ItemStockPostingResult[]> {
        return prisma.$transaction(async (tx) => {
            await lockItemStockOutlets(tx, entries.flatMap((row) => (row.outlet_id === undefined ? [] : [row.outlet_id])));
            await lockItemStockItems(tx, entries.map((row) => row.item_id));
            return postItemStockEntries(tx, entries, context);
        }, TX);
    }

    test("S7g: a posting with sales_import_id writes that id on every movement", async () => {
        const fgA = await newItem("FG");
        const fgB = await newItem("FG");
        const header = await insertSalesImport();
        try {
            await postAtOutlet([salesEntry(fgA, header.outletId, 5), salesEntry(fgB, header.outletId, 4)], ctx("Setup"));
            const group = randomUUID();

            await postAtOutlet(
                [salesEntry(fgA, header.outletId, -2), salesEntry(fgB, header.outletId, 1, "RETURN")],
                ctx("Penjualan outlet", { posting_group_id: group, sales_import_id: header.id }),
            );

            const linked = await prisma.itemStockMovement.findMany({ where: { sales_import_id: header.id }, orderBy: { item_id: "asc" } });
            expect(linked).toHaveLength(2);
            expect(linked.every((row) => row.posting_group_id === group && row.outlet_id === header.outletId)).toBe(true);
            expect(linked.every((row) => row.disposal_id === null && row.outlet_return_id === null)).toBe(true);
            const setup = await prisma.itemStockMovement.findMany({ where: { item_id: { in: [fgA, fgB] }, sales_import_id: null } });
            expect(setup).toHaveLength(2);
        } finally {
            await removeSalesImport(header);
        }
    });

    test("S7g: a context with sales_import_id and another document link throws RangeError before any write", async () => {
        const fg = await newItem("FG");
        const header = await insertSalesImport();
        try {
            await postAtOutlet([salesEntry(fg, header.outletId, 5)], ctx("Setup"));

            await expect(
                postAtOutlet([salesEntry(fg, header.outletId, -1)], ctx("Both", { sales_import_id: header.id, disposal_id: randomUUID() })),
            ).rejects.toBeInstanceOf(RangeError);
            await expect(
                postAtOutlet([salesEntry(fg, header.outletId, -1)], ctx("Both", { sales_import_id: header.id, outlet_return_id: randomUUID() })),
            ).rejects.toBeInstanceOf(RangeError);

            expect(await prisma.itemStockMovement.findMany({ where: { item_id: fg } })).toHaveLength(1);
            const rows = await prisma.itemStockBalance.findMany({ where: { item_id: fg, outlet_id: header.outletId } });
            expect(rows.map((row) => Number(row.qty))).toEqual([5]);
        } finally {
            await removeSalesImport(header);
        }
    });
});

describe("S7f: outlet keys (BR76, BR82, BR86; flow.md → S7f Ledger changes)", () => {
    const frozenWarehouse = { id: "" };
    const OPNAME = { warehouseId: "", pjId: TEST_SUPERADMIN_ID };

    beforeAll(async () => {
        frozenWarehouse.id = (await prisma.warehouse.create({
            data: { slug: `${PREFIX}gdg-s7f-frozen`, name: "IST Gudang S7f Beku", type: ["FINISH_GOODS"] },
        })).id;
        OPNAME.warehouseId = frozenWarehouse.id;
    });

    async function newOutlet(options: { trashed?: boolean } = {}): Promise<string> {
        const suffix = randomUUID().slice(0, 8);
        const outlet = await prisma.outlet.create({
            data: {
                slug: `${PREFIX}otl-${suffix}`,
                code: `${PREFIX}${suffix}`,
                name: `${PREFIX}Outlet ${suffix}`,
                deleted_at: options.trashed ? new Date() : null,
            },
        });
        return outlet.id;
    }

    const outletEntry = (
        itemId: string,
        itemType: ItemType,
        outletId: string,
        delta: Prisma.Decimal.Value,
        options: { condition?: StockCondition; key?: string } = {},
    ): ItemStockEntry => ({
        item_id: itemId,
        item_type: itemType,
        outlet_id: outletId,
        stock_condition: options.condition ?? "GOOD",
        delta,
        idempotency_key: options.key,
    });

    // The Lock order of flow.md → S7f: Warehouses FOR SHARE, outlets FOR SHARE, items FOR UPDATE, then the ledger.
    async function postMixed(entries: ItemStockEntry[], context: ItemStockContext = ctx()): Promise<ItemStockPostingResult[]> {
        return prisma.$transaction(async (tx) => {
            for (const id of [...new Set(entries.flatMap((row) => (row.warehouse_id === undefined ? [] : [row.warehouse_id])))].sort()) {
                await lockItemStockWarehouse(tx, id);
            }
            await lockItemStockOutlets(tx, entries.flatMap((row) => (row.outlet_id === undefined ? [] : [row.outlet_id])));
            await lockItemStockItems(tx, entries.map((row) => row.item_id));
            return postItemStockEntries(tx, entries, context);
        }, TX);
    }

    async function reserveAtOutlet(entries: ItemStockReservationEntry[]): Promise<ItemStockReservationResult[]> {
        return prisma.$transaction(async (tx) => {
            await lockItemStockOutlets(tx, entries.flatMap((row) => (row.outlet_id === undefined ? [] : [row.outlet_id])));
            await lockItemStockItems(tx, entries.map((row) => row.item_id));
            return changeItemStockReservations(tx, entries);
        }, TX);
    }

    const outletRows = (itemId: string, outletId: string) =>
        prisma.itemStockBalance.findMany({ where: { item_id: itemId, outlet_id: outletId }, orderBy: { stock_condition: "asc" } });

    test("AC145: an outlet GOOD entry creates the balance row with outlet_id and a movement with outlet_id", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();

        const [result] = await postMixed([outletEntry(fg, "FG", outletId, 5)], ctx("Adjust outlet"));

        expect(result!.qty_before.toString()).toBe("0");
        expect(result!.qty_after.toString()).toBe("5");
        const [row] = await outletRows(fg, outletId);
        expect(row).toMatchObject({ warehouse_id: null, outlet_id: outletId, stock_condition: "GOOD", item_type: "FG" });
        expect(Number(row!.qty)).toBe(5);
        const [movement] = await prisma.itemStockMovement.findMany({ where: { item_id: fg } });
        expect(movement).toMatchObject({ warehouse_id: null, outlet_id: outletId, stock_condition: "GOOD", movement_type: "IN", qty_before: expect.anything() });
        expect(Number(movement!.qty_after)).toBe(5);
    });

    test("BR76: a RETURN entry at an outlet posts, and GOOD and RETURN are two rows of one outlet", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();

        await postMixed([outletEntry(fg, "FG", outletId, 6)], ctx("Setup"));
        await postMixed([
            outletEntry(fg, "FG", outletId, -2),
            outletEntry(fg, "FG", outletId, 2, { condition: "RETURN" }),
        ], ctx("Good ke Return"));

        const rows = await outletRows(fg, outletId);
        expect(rows.map((row) => [row.stock_condition, Number(row.qty)])).toEqual([["GOOD", 4], ["RETURN", 2]]);
    });

    test("the second posting of an outlet key updates the same row, and the same key at a Warehouse is another row", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();

        await postMixed([outletEntry(fg, "FG", outletId, 3)], ctx("Setup"));
        await postMixed([outletEntry(fg, "FG", outletId, 4)], ctx("Setup"));
        await post([entry(fg, "FG", 9)], ctx("Setup"));

        expect((await outletRows(fg, outletId)).map((row) => Number(row.qty))).toEqual([7]);
        expect(await balances(fg)).toEqual([9]);
    });

    test("BR82: an OUT below 0 at an outlet answers 400 STOCK_INSUFFICIENT with the outlet in the detail and the text", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        await postMixed([outletEntry(fg, "FG", outletId, 2)], ctx("Setup"));

        const refused = await postMixed([outletEntry(fg, "FG", outletId, -3)], ctx("Jual")).catch((err: unknown) => err);

        expect(refused).toMatchObject({
            statusCode: 400,
            code: "STOCK_INSUFFICIENT",
            message: "Saldo GOOD di outlet ini 2. Jumlah 3 melebihi saldo itu.",
            details: [{ item_id: fg, outlet_id: outletId, stock_condition: "GOOD", on_hand_qty: 2, reserved_qty: 0, available_qty: 2 }],
        });
        expect((refused as { details: Array<Record<string, unknown>> }).details[0]).not.toHaveProperty("warehouse_id");
        expect((await outletRows(fg, outletId)).map((row) => Number(row.qty))).toEqual([2]);
    });

    test("BR76: REJECT, HOLD, and an RM item at an outlet are refused with STOCK_CONDITION_INVALID and change nothing", async () => {
        const fg = await newItem("FG");
        const rm = await newItem("RM");
        const outletId = await newOutlet();

        for (const condition of ["REJECT", "HOLD"] as const) {
            await expect(postMixed([outletEntry(fg, "FG", outletId, 1, { condition })])).rejects.toMatchObject({
                statusCode: 400,
                code: "STOCK_CONDITION_INVALID",
            });
        }
        await expect(postMixed([outletEntry(rm, "RM", outletId, 1)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });

        expect(await outletRows(fg, outletId)).toHaveLength(0);
        expect(await outletRows(rm, outletId)).toHaveLength(0);
        expect(await prisma.itemStockMovement.count({ where: { item_id: { in: [fg, rm] } } })).toBe(0);
    });

    test("AC145: an outlet in Trash and an unknown outlet are refused with STOCK_LOCATION_INVALID; the lock returns deleted_at", async () => {
        const fg = await newItem("FG");
        const trashed = await newOutlet({ trashed: true });
        const live = await newOutlet();
        const missing = randomUUID();

        await expect(postMixed([outletEntry(fg, "FG", trashed, 1)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        await expect(postMixed([outletEntry(fg, "FG", missing, 1)])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        expect(await outletRows(fg, trashed)).toHaveLength(0);

        const locked = await prisma.$transaction((tx) => lockItemStockOutlets(tx, [trashed, live, missing, live]), TX);
        expect(locked).toHaveLength(2);
        expect(new Map(locked.map((row) => [row.id, row.deleted_at !== null]))).toEqual(new Map([[trashed, true], [live, false]]));
    });

    test("an outlet that goes to Trash after the lock waits is refused (L354: the read follows the lock)", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        await prisma.outlet.update({ where: { id: outletId }, data: { deleted_at: new Date() } });

        await expect(postMixed([outletEntry(fg, "FG", outletId, 1)])).rejects.toMatchObject({ code: "STOCK_LOCATION_INVALID" });
    });

    test("BR86: an outlet entry has no freeze check, and a frozen Warehouse still blocks the Warehouse side of a mixed posting", async () => {
        await cleanupOpnames(PREFIX);
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        await post([entry(fg, "FG", 5, { warehouseId: frozenWarehouse.id })], ctx("Setup"));
        await createItemOpnameRow({ ...OPNAME, status: "COUNTING" });

        await postMixed([outletEntry(fg, "FG", outletId, 2)], ctx("Terima di outlet"));
        await expect(postMixed([
            entry(fg, "FG", -1, { warehouseId: frozenWarehouse.id }),
            outletEntry(fg, "FG", outletId, 1),
        ], ctx("Kiriman"))).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect((await outletRows(fg, outletId)).map((row) => Number(row.qty))).toEqual([2]);
        await cleanupOpnames(PREFIX);
    });

    test("BR78: a RETURN reservation at an outlet moves reserved_qty, writes no movement, and holds the OUT to Tersedia", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        await postMixed([outletEntry(fg, "FG", outletId, 4, { condition: "RETURN" })], ctx("Setup"));

        const [result] = await reserveAtOutlet([{ item_id: fg, item_type: "FG", outlet_id: outletId, stock_condition: "RETURN", reserve_delta: 3 }]);

        expect(result!.reserved_after.toString()).toBe("3");
        const [row] = await outletRows(fg, outletId);
        expect([Number(row!.qty), Number(row!.reserved_qty)]).toEqual([4, 3]);
        expect(await movementsOf(fg)).toHaveLength(1);
        await expect(postMixed([outletEntry(fg, "FG", outletId, -2, { condition: "RETURN" })])).rejects.toMatchObject({
            code: "STOCK_INSUFFICIENT",
            message: "Tersedia RETURN di outlet ini 1. Jumlah 2 melebihi stok yang tersedia.",
        });
        await reserveAtOutlet([{ item_id: fg, item_type: "FG", outlet_id: outletId, stock_condition: "RETURN", reserve_delta: -3 }]);
        expect(Number((await outletRows(fg, outletId))[0]!.reserved_qty)).toBe(0);
    });

    test("BR78: a GOOD reservation at an outlet is refused, also on an entry with reserve_delta", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        await postMixed([outletEntry(fg, "FG", outletId, 4)], ctx("Setup"));

        await expect(reserveAtOutlet([{ item_id: fg, item_type: "FG", outlet_id: outletId, stock_condition: "GOOD", reserve_delta: 1 }]))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_CONDITION_INVALID" });
        await expect(postMixed([{ ...outletEntry(fg, "FG", outletId, 1), reserve_delta: 1 }])).rejects.toMatchObject({ code: "STOCK_CONDITION_INVALID" });

        expect(Number((await outletRows(fg, outletId))[0]!.reserved_qty)).toBe(0);
    });

    test("a key with both ids or none is a RangeError, for a posting, a reservation, a read, and a covers check", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        const both = { item_id: fg, item_type: "FG" as const, warehouse_id: warehouse.id, outlet_id: outletId, stock_condition: "GOOD" as const, delta: 1 };
        const none = { item_id: fg, item_type: "FG" as const, stock_condition: "GOOD" as const, delta: 1 };

        for (const bad of [both, none]) {
            await expect(postMixed([bad])).rejects.toThrow(RangeError);
            await expect(reserveAtOutlet([{ ...bad, reserve_delta: 1 }])).rejects.toThrow(RangeError);
            await expect(readItemStockBalances(prisma, [bad])).rejects.toThrow(RangeError);
            await expect(assertItemStockCovers(prisma, [bad])).rejects.toThrow(RangeError);
        }
        expect(await prisma.itemStockMovement.count({ where: { item_id: fg } })).toBe(0);
    });

    test("readItemStockBalances and assertItemStockCovers read the outlet key beside a Warehouse key of the same item", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        await post([entry(fg, "FG", 9)], ctx("Setup"));
        await postMixed([outletEntry(fg, "FG", outletId, 2)], ctx("Setup"));

        const rows = await readItemStockBalances(prisma, [
            { item_id: fg, outlet_id: outletId, stock_condition: "GOOD" },
            { item_id: fg, warehouse_id: warehouse.id, stock_condition: "GOOD" },
            { item_id: fg, outlet_id: outletId, stock_condition: "RETURN" },
        ]);

        expect(rows.map((row) => [row.warehouse_id, row.outlet_id, Number(row.qty)])).toEqual([
            [warehouse.id, null, 9],
            [null, outletId, 2],
        ]);
        await assertItemStockCovers(prisma, [outletEntry(fg, "FG", outletId, -2)]);
        await expect(assertItemStockCovers(prisma, [outletEntry(fg, "FG", outletId, -3)])).rejects.toMatchObject({ code: "STOCK_INSUFFICIENT" });
    });

    test("S11: a retry of an outlet posting with the same key replays its movement and posts once", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        const key = randomUUID();
        const idempotency = { scope: `${PREFIX}s7f-scope`, request_hash: "a".repeat(64) };

        const first = await postMixed([outletEntry(fg, "FG", outletId, 3, { key })], ctx("Adjust", { idempotency }));
        const again = await postMixed([outletEntry(fg, "FG", outletId, 3, { key })], ctx("Adjust", { idempotency }));

        expect(again[0]!.movement_id).toBe(first[0]!.movement_id);
        expect((await outletRows(fg, outletId)).map((row) => Number(row.qty))).toEqual([3]);
        expect(await movementsOf(fg)).toHaveLength(1);
    });

    // D14, T07: the first posting of a key has no balance row to lock, so the item lock is the only guard before the unique key.
    test("ten parallel first postings on a new outlet balance all land: one row, the sum, and a chain of qty_before 0 to 9", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();

        const results = await Promise.allSettled(Array.from({ length: 10 }, () => postMixed([outletEntry(fg, "FG", outletId, 1)], ctx("Race pertama"))));

        expect(results.filter((result) => result.status === "rejected")).toHaveLength(0);
        const rows = await outletRows(fg, outletId);
        expect(rows).toHaveLength(1);
        expect(Number(rows[0]!.qty)).toBe(10);
        const movements = await movementsOf(fg);
        expect(movements).toHaveLength(10);
        expect(movements.map((movement) => movement.qty_before).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    });

    test("a held item lock: two first postings on a new outlet balance wait, then both land on one row", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg} FOR UPDATE`;
        });

        const first = postMixed([outletEntry(fg, "FG", outletId, 3)], ctx("Race pertama"));
        const second = postMixed([outletEntry(fg, "FG", outletId, 4)], ctx("Race pertama"));
        await releaseWhenWaiting(held, 2, [first, second]);
        await Promise.all([first, second]);

        const rows = await outletRows(fg, outletId);
        expect(rows).toHaveLength(1);
        expect(Number(rows[0]!.qty)).toBe(7);
        expect(await movementsOf(fg)).toHaveLength(2);
    });

    // S11, T08: the key lock is the guard when two postings share a key but hold no common item lock; the item lock covers the same-item case.
    test("S11: two parallel outlet postings with the same key and payload give one movement and one replay", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        const key = randomUUID();
        const idempotency = { scope: `${PREFIX}s7f-par-scope`, request_hash: "e".repeat(64) };

        const results = await Promise.all([
            postMixed([outletEntry(fg, "FG", outletId, 3, { key })], ctx("Adjust", { idempotency })),
            postMixed([outletEntry(fg, "FG", outletId, 3, { key })], ctx("Adjust", { idempotency })),
        ]);

        expect(results[0]![0]!.movement_id).toBe(results[1]![0]!.movement_id);
        expect((await outletRows(fg, outletId)).map((row) => Number(row.qty))).toEqual([3]);
        expect(await movementsOf(fg)).toHaveLength(1);
    });

    test("S11 (held item lock): two outlet postings with the same key and payload wait for the item lock, then give one movement", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();
        const key = randomUUID();
        const idempotency = { scope: `${PREFIX}s7f-held-scope`, request_hash: "7".repeat(64) };
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg} FOR UPDATE`;
        });

        const first = postMixed([outletEntry(fg, "FG", outletId, 3, { key })], ctx("Adjust", { idempotency }));
        const second = postMixed([outletEntry(fg, "FG", outletId, 3, { key })], ctx("Adjust", { idempotency }));
        await releaseWhenWaiting(held, 2, [first, second]);
        const [a, b] = await Promise.all([first, second]);

        expect(a[0]!.movement_id).toBe(b[0]!.movement_id);
        expect((await outletRows(fg, outletId)).map((row) => Number(row.qty))).toEqual([3]);
        expect(await movementsOf(fg)).toHaveLength(1);
    });

    test("S11: two parallel outlet postings with the same key, two items, and another payload: one posts, the other answers IDEMPOTENCY_CONFLICT", async () => {
        const fgA = await newItem("FG");
        const fgB = await newItem("FG");
        const outletId = await newOutlet();
        const key = randomUUID();
        const scope = `${PREFIX}s7f-conflict-scope`;

        const results = await Promise.allSettled([
            postMixed([outletEntry(fgA, "FG", outletId, 3, { key })], ctx("Adjust", { idempotency: { scope, request_hash: "f".repeat(64) } })),
            postMixed([outletEntry(fgB, "FG", outletId, 4, { key })], ctx("Adjust", { idempotency: { scope, request_hash: "9".repeat(64) } })),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const refused = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(refused?.reason).toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: { in: [fgA, fgB] }, idempotency_key: key } });
        expect(movements).toHaveLength(1);
        const rowsA = await outletRows(fgA, outletId);
        const rowsB = await outletRows(fgB, outletId);
        expect(rowsA.length + rowsB.length).toBe(1);
    });

    test("the opname post stays a Warehouse operation: an outlet entry is a type error and a runtime RangeError", async () => {
        const fg = await newItem("FG");
        const outletId = await newOutlet();

        // @ts-expect-error an opname entry needs warehouse_id
        const outletOpname: ItemStockOpnameEntry = { item_id: fg, item_type: "FG", outlet_id: outletId, stock_condition: "GOOD", delta: 1 };

        await expect(prisma.$transaction((tx) => postItemStockOpname(tx, randomUUID(), [outletOpname], { actor: ACTOR, reason: "x" }), TX))
            .rejects.toThrow(RangeError);
    });
});

// S4-2c N4, BR50: a QC_INCOMING Warehouse holds a REJECT reservation (for a disposal) and nothing else.
describe("S4-2c N4: REJECT reservation at the QC Warehouse (BR47, BR50)", () => {
    const reservationAt = (warehouseId: string, itemId: string, itemType: ItemType, delta: number, condition: StockCondition): ItemStockReservationEntry => ({
        item_id: itemId,
        item_type: itemType,
        warehouse_id: warehouseId,
        stock_condition: condition,
        reserve_delta: delta,
    });

    const reserve = (entries: ItemStockReservationEntry[]): Promise<ItemStockReservationResult[]> =>
        prisma.$transaction(async (tx) => {
            await lockForPosting(tx, entries[0]!.warehouse_id!, entries.map((row) => row.item_id));
            return changeItemStockReservations(tx, entries);
        }, TX);

    const rowOf = async (itemId: string, warehouseId: string, condition: StockCondition) => {
        const row = await prisma.itemStockBalance.findFirstOrThrow({ where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: condition } });
        return { qty: Number(row.qty), reserved: Number(row.reserved_qty) };
    };

    async function stockedAtQc(type: ItemType): Promise<{ item: string; qcId: string }> {
        const qc = await ensureQcWarehouse();
        const item = await newItem(type);
        await post([entry(item, type, 6, { warehouseId: qc.id, condition: "GOOD" }), entry(item, type, 5, { warehouseId: qc.id, condition: "REJECT" })], ctx("Setup"));
        return { item, qcId: qc.id };
    }

    test("a REJECT reservation of 3 at the QC Warehouse is written, then released, with no movement", async () => {
        const { item, qcId } = await stockedAtQc("FG");
        const movementsBefore = await movementsOf(item);

        await reserve([reservationAt(qcId, item, "FG", 3, "REJECT")]);
        expect(await rowOf(item, qcId, "REJECT")).toEqual({ qty: 5, reserved: 3 });
        await reserve([reservationAt(qcId, item, "FG", -3, "REJECT")]);

        expect(await rowOf(item, qcId, "REJECT")).toEqual({ qty: 5, reserved: 0 });
        expect(await movementsOf(item)).toEqual(movementsBefore);
    });

    test("a REJECT reservation above Sisa at the QC Warehouse answers STOCK_INSUFFICIENT", async () => {
        const { item, qcId } = await stockedAtQc("RM");

        await expect(reserve([reservationAt(qcId, item, "RM", 5.5, "REJECT")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });

        expect(await rowOf(item, qcId, "REJECT")).toEqual({ qty: 5, reserved: 0 });
    });

    test("BR50: a GOOD reservation at the QC Warehouse stays refused, and a RETURN one too", async () => {
        const { item, qcId } = await stockedAtQc("FG");

        await expect(reserve([reservationAt(qcId, item, "FG", 1, "GOOD")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        await expect(reserve([reservationAt(qcId, item, "FG", 1, "RETURN")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });

        expect(await rowOf(item, qcId, "GOOD")).toEqual({ qty: 6, reserved: 0 });
    });

    test("a REJECT reservation at a trashed QC Warehouse is refused", async () => {
        const { item, qcId } = await stockedAtQc("FG");
        await prisma.warehouse.update({ where: { id: qcId }, data: { deleted_at: new Date() } });
        try {
            await expect(reserve([reservationAt(qcId, item, "FG", 1, "REJECT")])).rejects.toMatchObject({ statusCode: 400, code: "STOCK_LOCATION_INVALID" });
        } finally {
            await ensureQcWarehouse();
        }
    });
});

// S11 (integration items): the managed-outlet read of lockItemStockOutlets, the entry posting group, and two entries of one key.
describe("S11 integration ledger changes", () => {
    async function newOutlet(): Promise<string> {
        const suffix = randomUUID().slice(0, 8);
        const outlet = await prisma.outlet.create({ data: { slug: `${PREFIX}o11-${suffix}`, code: `${PREFIX}${suffix}`, name: `${PREFIX}Outlet ${suffix}` } });
        return outlet.id;
    }

    async function newClient(): Promise<string> {
        const suffix = randomUUID().slice(0, 8);
        const client = await prisma.integrationClient.create({
            data: { code: `${PREFIX}client-${suffix}`, name: `${PREFIX}Client`, scopes: ["integration:stock:write"], created_by: ACTOR },
        });
        return client.id;
    }

    const assign = (clientId: string, outletId: string) =>
        prisma.integrationStockLocation.create({ data: { client_id: clientId, outlet_id: outletId, created_by: ACTOR } });

    const lockOutlets = (ids: string[]) => prisma.$transaction((tx) => lockItemStockOutlets(tx, ids), TX);

    const outletEntry = (itemId: string, outletId: string, delta: number, key: string, group?: string): ItemStockEntry => ({
        item_id: itemId,
        item_type: "FG",
        outlet_id: outletId,
        stock_condition: "GOOD",
        delta,
        idempotency_key: key,
        ...(group === undefined ? {} : { posting_group_id: group }),
    });

    const idem = (extra: Partial<ItemStockContext> = {}) => ctx("sale", { idempotency: { scope: `integration:${PREFIX}scope`, request_hash: "a".repeat(64) }, ...extra });

    async function postAtOutlet(entries: ItemStockEntry[], context: ItemStockContext): Promise<ItemStockPostingResult[]> {
        return prisma.$transaction(async (tx) => {
            await lockItemStockOutlets(tx, entries.map((row) => row.outlet_id!));
            await lockItemStockItems(tx, entries.map((row) => row.item_id));
            return postItemStockEntries(tx, entries, context);
        }, TX);
    }

    test("lockItemStockOutlets returns a null integration_client_id for a free outlet", async () => {
        const outletId = await newOutlet();

        const rows = await lockOutlets([outletId]);

        expect(rows).toEqual([{ id: outletId, deleted_at: null, integration_client_id: null }]);
    });

    test("lockItemStockOutlets returns the active client and ignores an ended assignment", async () => {
        const assigned = await newOutlet();
        const ended = await newOutlet();
        const clientId = await newClient();
        await assign(clientId, assigned);
        await assign(clientId, ended);
        await prisma.integrationStockLocation.updateMany({ where: { outlet_id: ended }, data: { removed_at: new Date(), removed_by: ACTOR } });

        const rows = await lockOutlets([assigned, ended]);

        const clientOf = new Map(rows.map((row) => [row.id, row.integration_client_id]));
        expect(clientOf.get(assigned)).toBe(clientId);
        expect(clientOf.get(ended)).toBeNull();
    });

    test("lockItemStockOutlets sees an assignment that a client save commits before the share lock (L381)", async () => {
        const outletId = await newOutlet();
        const clientId = await newClient();
        // The client save: outlet FOR UPDATE, then the assignment row, then commit on release.
        const save = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${outletId} FOR UPDATE`;
            await tx.integrationStockLocation.create({ data: { client_id: clientId, outlet_id: outletId, created_by: ACTOR } });
        });
        let seen: Awaited<ReturnType<typeof lockOutlets>> | undefined;
        const reader = lockOutlets([outletId]).then((rows) => { seen = rows; });
        await waitForLockWaiters(1);
        expect(seen).toBeUndefined();

        await save.release();
        await reader;

        expect(seen).toEqual([{ id: outletId, deleted_at: null, integration_client_id: clientId }]);
    });

    test("a client save that changes the outlet waits for a posting that holds the outlet share lock", async () => {
        const outletId = await newOutlet();
        const posting = await holdLock(async (tx) => {
            await lockItemStockOutlets(tx, [outletId]);
        });
        let saved = false;
        const save = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${outletId} FOR UPDATE`;
        }, TX).then(() => { saved = true; });
        await waitForLockWaiters(1);
        expect(saved).toBe(false);

        await posting.release();
        await save;

        expect(saved).toBe(true);
    });

    test("an entry posting_group_id lands on its movement, and the context group stays for an entry without one", async () => {
        const outletId = await newOutlet();
        const fg = await newItem("FG");
        const own = randomUUID();
        const context = idem();

        await postAtOutlet([outletEntry(fg, outletId, 5, randomUUID(), own)], context);
        await postAtOutlet([outletEntry(fg, outletId, 1, randomUUID())], idem());

        const rows = await prisma.itemStockMovement.findMany({ where: { item_id: fg, outlet_id: outletId }, orderBy: { id: "asc" } });
        expect(rows).toHaveLength(2);
        expect(rows[0]!.posting_group_id).toBe(own);
        expect(rows[1]!.posting_group_id).not.toBe(own);
    });

    test("an entry posting_group_id with a document link throws RangeError before any write", async () => {
        const outletId = await newOutlet();
        const fg = await newItem("FG");
        await postAtOutlet([outletEntry(fg, outletId, 5, randomUUID())], idem());

        const group = randomUUID();
        await expect(
            postAtOutlet([outletEntry(fg, outletId, -1, randomUUID(), group)], idem({ sales_import_id: randomUUID() })),
        ).rejects.toBeInstanceOf(RangeError);
        await expect(
            postAtOutlet([outletEntry(fg, outletId, -1, randomUUID(), group)], idem({ condition_document_id: group, posting_group_id: group })),
        ).rejects.toBeInstanceOf(RangeError);

        expect(await prisma.itemStockMovement.findMany({ where: { item_id: fg } })).toHaveLength(1);
    });

    test("AC26: two entries of one key chain 5→4→2, each with its own posting group", async () => {
        const outletId = await newOutlet();
        const fg = await newItem("FG");
        await postAtOutlet([outletEntry(fg, outletId, 5, randomUUID())], idem());
        const first = outletEntry(fg, outletId, -1, randomUUID(), randomUUID());
        const second = outletEntry(fg, outletId, -2, randomUUID(), randomUUID());

        const results = await postAtOutlet([first, second], idem());

        expect(results.map((row) => [Number(row.qty_before), Number(row.qty_after)])).toEqual([[5, 4], [4, 2]]);
        const stored = await prisma.itemStockMovement.findMany({ where: { idempotency_key: { in: [first.idempotency_key!, second.idempotency_key!] } } });
        const byKey = new Map(stored.map((row) => [row.idempotency_key, row]));
        expect([Number(byKey.get(first.idempotency_key!)!.qty_before), Number(byKey.get(first.idempotency_key!)!.qty_after)]).toEqual([5, 4]);
        expect([Number(byKey.get(second.idempotency_key!)!.qty_before), Number(byKey.get(second.idempotency_key!)!.qty_after)]).toEqual([4, 2]);
        expect(byKey.get(first.idempotency_key!)!.posting_group_id).toBe(first.posting_group_id!);
        expect(byKey.get(second.idempotency_key!)!.posting_group_id).toBe(second.posting_group_id!);
        expect(first.posting_group_id).not.toBe(second.posting_group_id);
        const balance = await prisma.itemStockBalance.findFirst({ where: { item_id: fg, outlet_id: outletId, stock_condition: "GOOD" } });
        expect(Number(balance!.qty)).toBe(2);
    });
});
