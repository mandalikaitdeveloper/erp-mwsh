import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemStockImportPreviewSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getStatus } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { processItemStockImportJob } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { cleanupItemStock } from "../stock.fixture.js";
import { clearImportRedis, IMPORT_LOCK_KEY, IMPORT_OWNER, OTHER_OWNER, seedItems, seedWarehouse } from "./import.fixture.js";

// Item stock import races (T13; AB17, AC69, AC70 part 1, AC86 race; BR43, BR45; S11, T07).
// AB17 runs parallel executes through the route. AC69 and AC86 are held-lock races: a test transaction holds a row
// lock, the processor runs with a fake job, the test waits until Postgres shows the chunk as a lock waiter, and then
// it commits (backend-testing → integrity.md, L036, L042). No worker runs in this file, so the jobs stay in the queue.

const P = "irace-";
const BASE = "/api/app/warehouse/item-stock";
const WAREHOUSE = `${P}gfg-sby`;
const HAS_STOCK_TEXT = "Item sudah punya stok di gudang ini. Pakai Adjust.";
const WAREHOUSE_TEXT = "Gudang tidak dapat dipakai.";
const FILE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`];

let token = "";
let warehouseId = "";
let itemIds: Record<string, string> = {};

const auth = (as = token): Record<string, string> => ({ Authorization: `Bearer ${as}` });
const dataOf = async (res: Response) => ((await res.json()) as { data: Record<string, unknown> }).data;
const jobOf = (importId: string, owner = IMPORT_OWNER) => ({ data: { import_id: importId, type: "FG", actor_email: owner } });

async function previewOf(lines = FILE, as = token) {
    const form = new FormData();
    form.append("location_slug", WAREHOUSE);
    form.append("file", new File([lines.join("\n")], "saldo.csv", { type: "text/csv" }));
    const res = await app.request(`${BASE}/fg/import/preview`, { method: "POST", headers: auth(as), body: form });
    expect(res.status).toBe(200);
    return ResponseItemStockImportPreviewSchema.parse(await dataOf(res));
}
const execute = (importId: string, as = token) =>
    app.request(`${BASE}/fg/import/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth(as) },
        body: JSON.stringify({ import_id: importId }),
    });
const adjustIn = (itemId: string, qty: number) =>
    app.request(`${BASE}/fg/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth() },
        body: JSON.stringify({ item_id: itemId, location_slug: WAREHOUSE, mode: "IN", qty, reason: "Koreksi uji", idempotency_key: randomUUID() }),
    });

const goodQty = async (itemId: string): Promise<string> => {
    const row = await prisma.itemStockBalance.findFirst({ where: { item_id: itemId, warehouse_id: warehouseId, stock_condition: "GOOD" } });
    return row ? row.qty.toFixed(0) : "none";
};
const importMovements = (importId: string) => prisma.itemStockMovement.count({ where: { posting_group_id: importId } });

// Sessions that wait for a lock held by the test transaction with the backend pid `holderPid` (L153). A session that
// waits for any other lock of the database never counts (CODE review be r1, S6-F1).
async function lockWaitersOf(holderPid: number): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

// Holds `SELECT ... FOR UPDATE` on the Warehouse row in a test transaction. `whileHeld` runs inside it, so its change
// commits together with the release. The caller releases after the chunk waits. `pid` is the backend pid of the holder.
async function holdWarehouseLock(whileHeld: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>): Promise<{ pid: number; release: () => Promise<void> }> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: (pid: number) => void;
    const lockTaken = new Promise<number>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${warehouseId} FOR UPDATE`;
        const [session] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid()::int AS pid`;
        await whileHeld(tx);
        taken(session!.pid);
        await released;
    }, { timeout: 20_000 });
    const pid = await lockTaken;
    return { pid, release: async () => { release(); await holder; } };
}

beforeEach(async () => {
    token = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        email: IMPORT_OWNER,
        perms: ["warehouse:item-stock:fg:read", "warehouse:item-stock:fg:write"],
        is_system: false,
    });
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
    warehouseId = await seedWarehouse(P, "gfg-sby");
    itemIds = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
});

afterAll(async () => {
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
});

describe("AB17 double and parallel executes (S11, BR45)", () => {
    test("two parallel identical executes answer 202 with one state and leave one job in the queue", async () => {
        const { import_id } = await previewOf();

        const results = await Promise.all([execute(import_id), execute(import_id)]);

        expect(results.map((res) => res.status)).toEqual([202, 202]);
        const states = await Promise.all(results.map(async (res) => (await dataOf(res)).state));
        expect(states).toEqual(["QUEUED", "QUEUED"]);
        expect(await getItemStockImportQueue().getJobs()).toHaveLength(1);
        expect((await getItemStockImportQueue().getJob(import_id))?.data).toEqual({ import_id, type: "FG", actor_email: IMPORT_OWNER });
        expect(await prisma.itemStockMovement.count({ where: { warehouse_id: warehouseId } })).toBe(0);
    });

    test("two parallel executes of two import ids for one Warehouse and type: one 202, one 409 IMPORT_IN_PROGRESS", async () => {
        // One account keeps one live preview per item type (T14 F2), so the second import belongs to another account.
        const otherToken = await encryptAccess({
            sub: TEST_STAFF_ID,
            role: "staff",
            email: OTHER_OWNER,
            perms: ["warehouse:item-stock:fg:read", "warehouse:item-stock:fg:write"],
            is_system: false,
        });
        const first = await previewOf();
        const second = await previewOf(FILE, otherToken);

        const results = await Promise.all([execute(first.import_id), execute(second.import_id, otherToken)]);

        expect(results.map((res) => res.status).sort()).toEqual([202, 409]);
        const refused = results.find((res) => res.status === 409)!;
        expect(((await refused.json()) as { code: string }).code).toBe("IMPORT_IN_PROGRESS");
        expect(await getItemStockImportQueue().getJobs()).toHaveLength(1);
    });
});

describe("AC69 an adjust posts after the preview and before the execute (BR43 under lock)", () => {
    test("the worker skips GOR-30 with the reason, posts KTB-OTB, and GOR-30 stays at 5", async () => {
        const preview = await previewOf();
        expect(preview.counts.valid).toBe(2);
        expect((await adjustIn(itemIds["GOR-30"]!, 5)).status).toBe(201);
        expect((await execute(preview.import_id)).status).toBe(202);

        await processItemStockImportJob(jobOf(preview.import_id));

        const status = await getStatus("FG", preview.import_id, IMPORT_OWNER);
        expect(status).toMatchObject({ state: "DONE", total: 3, processed: 3, posted: 1, skipped: 2, failed: 0 });
        expect(status.rows).toEqual([{ row_number: 2, sku: `${P}GOR-30`, result: "SKIPPED", message: HAS_STOCK_TEXT }]);
        expect(await goodQty(itemIds["GOR-30"]!)).toBe("5");
        expect(await goodQty(itemIds["KTB-OTB"]!)).toBe("8");
        expect(await importMovements(preview.import_id)).toBe(1);
    });
});

describe("the Redis lock expires while an import runs (BR43 under lock, BR45; CODE review be r1, S4-F1)", () => {
    // The lock is the one-at-a-time rule, not the guard of correctness (flow.md → Lock). Import A holds its chunk at the
    // Warehouse lock, its Redis lock key goes away (a TTL expiry), and import B of another account takes the key and runs
    // over the same item. Both chunks then post under the database locks: one posts, the other skips the item by BR43.
    test("two imports of one Warehouse and type run over the same item: one posts it, the other skips it, and the balance does not double", async () => {
        const otherToken = await encryptAccess({
            sub: TEST_STAFF_ID,
            role: "staff",
            email: OTHER_OWNER,
            perms: ["warehouse:item-stock:fg:read", "warehouse:item-stock:fg:write"],
            is_system: false,
        });
        const lockKey = IMPORT_LOCK_KEY("FG", warehouseId);
        const first = await previewOf(["SKU,QTY", `${P}GOR-30,12`]);
        const second = await previewOf(["SKU,QTY", `${P}GOR-30,7`], otherToken);
        expect((await execute(first.import_id)).status).toBe(202);
        expect(await redisClient.get(lockKey)).toBe(first.import_id);
        const held = await holdWarehouseLock(async () => {});

        const runFirst = processItemStockImportJob(jobOf(first.import_id));
        await waitUntil(async () => (await lockWaitersOf(held.pid)) === 1);
        // The TTL runs out while import A waits: import B takes the key and starts.
        await redisClient.del(lockKey);
        expect((await execute(second.import_id, otherToken)).status).toBe(202);
        expect(await redisClient.get(lockKey)).toBe(second.import_id);
        const runSecond = processItemStockImportJob(jobOf(second.import_id, OTHER_OWNER));
        await waitUntil(async () => (await lockWaitersOf(held.pid)) === 2);
        await held.release();
        await Promise.all([runFirst, runSecond]);

        const results = [
            { id: first.import_id, owner: IMPORT_OWNER, qty: "12", status: await getStatus("FG", first.import_id, IMPORT_OWNER) },
            { id: second.import_id, owner: OTHER_OWNER, qty: "7", status: await getStatus("FG", second.import_id, OTHER_OWNER) },
        ];
        const winners = results.filter((result) => result.status.posted === 1);
        const losers = results.filter((result) => result.status.posted === 0);
        expect(winners).toHaveLength(1);
        expect(losers).toHaveLength(1);
        expect(winners[0]!.status).toMatchObject({ state: "DONE", total: 1, posted: 1, skipped: 0, failed: 0, rows: [] });
        expect(losers[0]!.status).toMatchObject({ state: "DONE", total: 1, posted: 0, skipped: 1, failed: 0 });
        expect(losers[0]!.status.rows).toEqual([{ row_number: 2, sku: `${P}GOR-30`, result: "SKIPPED", message: HAS_STOCK_TEXT }]);
        // One movement in all, and the balance holds the quantity of the winner only (not 19).
        expect(await prisma.itemStockMovement.count({ where: { warehouse_id: warehouseId } })).toBe(1);
        expect(await importMovements(winners[0]!.id)).toBe(1);
        expect(await importMovements(losers[0]!.id)).toBe(0);
        expect(await goodQty(itemIds["GOR-30"]!)).toBe(winners[0]!.qty);
        expect(await redisClient.get(lockKey)).toBeNull();
    }, 60_000);
});

describe("AC86 a Warehouse goes to Trash while the chunk waits (BR42, BR45, BR44)", () => {
    test("the chunk waits for the held FOR UPDATE, then fails its rows with the Warehouse text and posts nothing", async () => {
        const preview = await previewOf();
        expect((await execute(preview.import_id)).status).toBe(202);
        const held = await holdWarehouseLock(async (tx) => {
            await tx.warehouse.update({ where: { id: warehouseId }, data: { deleted_at: new Date() } });
        });

        let settled = false;
        const attempt = processItemStockImportJob(jobOf(preview.import_id)).finally(() => { settled = true; });
        // Exactly one waiter: the chunk of this import, blocked by the held row.
        await waitUntil(async () => (await lockWaitersOf(held.pid)) === 1);
        expect(settled).toBe(false);
        await held.release();
        await attempt;

        const status = await getStatus("FG", preview.import_id, IMPORT_OWNER);
        expect(status).toMatchObject({ state: "DONE", total: 3, processed: 3, posted: 0, skipped: 1, failed: 2 });
        expect(status.rows).toEqual([
            { row_number: 2, sku: `${P}GOR-30`, result: "FAILED", message: WAREHOUSE_TEXT },
            { row_number: 3, sku: `${P}KTB-OTB`, result: "FAILED", message: WAREHOUSE_TEXT },
        ]);
        expect(await importMovements(preview.import_id)).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { warehouse_id: warehouseId } })).toBe(0);
    });
});
