import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { UnrecoverableError } from "bullmq";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { execute, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { processItemStockImportJob } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupOpnames, createItemOpnameRow } from "../../stock-opname/fixtures.js";
import { cleanupItemStock } from "../stock.fixture.js";
import { clearImportRedis, csvFile, hookStatusWrites, IMPORT_LOCK_KEY, IMPORT_OWNER, seedItems, seedWarehouse } from "./import.fixture.js";

// Item stock import worker: the processor frees the Redis lock in a `finally` when the attempt is terminal (QA Q8;
// AGENTS.md backend rules: a Redis SET NX lock is released in finally; flow.md → Import (S7d) → Failure). A terminal
// attempt is a success, an UnrecoverableError, or the last allowed attempt. A retryable error before the last attempt
// keeps the lock, so no other import starts during the backoff (BR45). Each test calls the processor alone: the
// `failed` handler never runs here, so a freed lock proves the release happens in the processor.

const P = "iwk-";
const FILE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`];
const ATTEMPTS = 3;

let warehouseId = "";

// A job as BullMQ hands it to the processor: `attemptsMade` counts the attempts that finished before this one.
const jobOf = (importId: string, attemptsMade: number) => ({
    data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER },
    attemptsMade,
    opts: { attempts: ATTEMPTS },
});
const lockOf = () => redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId));

// The preview and the execute run first, so the status is QUEUED and the lock is taken, as in production.
async function executed(): Promise<string> {
    const { import_id } = await preview("FG", csvFile(FILE), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
    await execute("FG", import_id, IMPORT_OWNER);
    return import_id;
}

async function failureOf(promise: Promise<unknown>): Promise<Error> {
    try {
        await promise;
    } catch (error) {
        return error as Error;
    }
    throw new Error("The promise did not reject");
}

// An attempt that ends with a plain (retryable) error: the status write after the chunk fails.
async function transientFailure(importId: string, attemptsMade: number): Promise<Error> {
    const hook = hookStatusWrites(async (write) => {
        if (write === 2) throw new Error("transient error after chunk 1");
    });
    try {
        return await failureOf(processItemStockImportJob(jobOf(importId, attemptsMade)));
    } finally {
        hook.restore();
    }
}

async function resetAll(): Promise<void> {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
}

describe("the processor frees the lock on a terminal attempt (Q8)", () => {
    beforeEach(async () => {
        await resetAll();
        warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(resetAll);

    test("a success frees the lock before the processor returns (before the completed event)", async () => {
        const importId = await executed();
        expect(await lockOf()).toBe(importId);

        await expect(processItemStockImportJob(jobOf(importId, 0))).resolves.toMatchObject({ posted: 2 });

        expect(await lockOf()).toBeNull();
    });

    test("an unrecoverable error (STOCK_WAREHOUSE_FROZEN) frees the lock in the processor", async () => {
        const importId = await executed();
        await createItemOpnameRow({ warehouseId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        const error = await failureOf(processItemStockImportJob(jobOf(importId, 0)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(error.message).toBe("STOCK_WAREHOUSE_FROZEN");
        expect(await lockOf()).toBeNull();
    });

    test("a retryable error on a non-final attempt keeps the lock of this import", async () => {
        const importId = await executed();

        const error = await transientFailure(importId, 0);

        expect(error.message).toBe("transient error after chunk 1");
        expect(await lockOf()).toBe(importId);
    });

    test("a retryable error on the second of three attempts still keeps the lock", async () => {
        const importId = await executed();

        await transientFailure(importId, 1);

        expect(await lockOf()).toBe(importId);
    });

    test("a retryable error on the last allowed attempt frees the lock in the processor", async () => {
        const importId = await executed();

        const error = await transientFailure(importId, ATTEMPTS - 1);

        expect(error.message).toBe("transient error after chunk 1");
        expect(await lockOf()).toBeNull();
    });

    test("the release is a compare-and-delete: the lock of another import stays on the last attempt", async () => {
        const importId = await executed();
        const other = crypto.randomUUID();
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), other, "EX", 900);

        const error = await failureOf(processItemStockImportJob(jobOf(importId, ATTEMPTS - 1)));

        expect(error.message).toBe("Another item stock import holds the lock of this Warehouse");
        expect(await lockOf()).toBe(other);
    });

    test("an unrecoverable error before the lock is known (invalid payload) releases nothing and keeps the lock of the import", async () => {
        const importId = await executed();

        const error = await failureOf(processItemStockImportJob({ data: { import_id: "not-a-uuid", type: "FG", actor_email: IMPORT_OWNER }, attemptsMade: 0, opts: { attempts: ATTEMPTS } }));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(await lockOf()).toBe(importId);
    });

    test("a job without attempt data counts as a single attempt: the lock is freed after a plain error", async () => {
        const importId = await executed();
        const hook = hookStatusWrites(async (write) => {
            if (write === 2) throw new Error("transient error after chunk 1");
        });
        try {
            await failureOf(processItemStockImportJob({ data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER } }));
        } finally {
            hook.restore();
        }

        expect(await lockOf()).toBeNull();
    });
});

// The movement count shows that the first attempt committed its chunk, so the keep-or-free choice never skips a post.
describe("a kept lock lets the retry finish (BR45)", () => {
    beforeEach(async () => {
        await resetAll();
        warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(resetAll);

    test("attempt 1 fails after its chunk, attempt 2 posts nothing twice and frees the lock", async () => {
        const importId = await executed();
        await transientFailure(importId, 0);
        expect(await lockOf()).toBe(importId);

        await processItemStockImportJob(jobOf(importId, 1));

        expect(await prisma.itemStockMovement.count({ where: { posting_group_id: importId } })).toBe(2);
        expect(await lockOf()).toBeNull();
    });
});
