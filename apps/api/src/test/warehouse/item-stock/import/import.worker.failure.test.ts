import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { UnrecoverableError } from "bullmq";
import { redisClient } from "../../../../config/redis.js";
import prisma from "../../../../config/prisma.js";
import { QUEUES } from "../../../../config/queue.js";
import { ConflictError } from "../../../../lib/errors.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../../lib/item-stock-ledger.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { ITEM_STOCK_IMPORT_FAILED_TEXT } from "../../../../modules/application/warehouse/item-stock/import/import-messages.shared.js";
import { itemStockImportRowKey } from "../../../../modules/application/warehouse/item-stock/import/import-chunk.shared.js";
import { buildItemStockImportFingerprint } from "../../../../modules/application/warehouse/item-stock/import/import-preview.shared.js";
import { ItemStockImportPreviewCacheSchema } from "../../../../modules/application/warehouse/item-stock/import/import.schema.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import {
    createItemStockImportWorker,
    processItemStockImportJob,
    recordItemStockImportFailure,
    toItemStockImportFailure,
} from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { cleanupItemStock } from "../stock.fixture.js";
import {
    clearImportRedis,
    csvFile,
    hookStatusWrites,
    IMPORT_LOCK_KEY,
    IMPORT_OWNER,
    IMPORT_PREVIEW_KEY,
    readStoredPreview,
    seedItems,
    seedWarehouse,
} from "./import.fixture.js";

// Item stock import worker, failure side (flow.md → Import (S7d) → Failure, Request hash; J05, J06, J07, J08, S11, T07).
// Unrecoverable defects, retryable states, and the `failed` handler. The processor runs with a fake job against the
// real test Postgres and Redis. The texts are pinned to docs: api.md → Import messages, ui.md → Messages.

const P = "iwf-";
const GENERIC_REASON = "Import gagal diproses. Baris yang sudah diposting tetap tersimpan. Hubungi admin jika masalah berlanjut.";
const PREVIEW_REASON = "Pratinjau tidak ditemukan atau sudah kedaluwarsa.";
const FILE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`];

let warehouseId = "";
let itemIds: Record<string, string> = {};

const jobOf = (importId: string) => ({ data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER } });
const failedJob = (importId: string, attemptsMade: number, attempts = 3) => ({
    data: { import_id: importId, type: "FG" as const, actor_email: IMPORT_OWNER },
    attemptsMade,
    opts: { attempts },
});

// The preview and the execute run first, so the status is QUEUED and the lock is taken, as in production.
async function executed(lines = FILE): Promise<string> {
    const { import_id } = await preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
    await execute("FG", import_id, IMPORT_OWNER);
    return import_id;
}

// Rewrites the stored preview, as a defect or a hand edit of Redis would. `refingerprint` keeps the fingerprint honest.
async function rewritePreview(importId: string, edit: (entries: Array<{ item_id: string | null; qty: number | null; result: string }>) => void, refingerprint: boolean) {
    const stored = await readStoredPreview(importId);
    const cache = ItemStockImportPreviewCacheSchema.parse(stored!.data);
    edit(cache.entries);
    if (refingerprint) cache.fingerprint = buildItemStockImportFingerprint(cache.entries);
    await redisClient.setex(IMPORT_PREVIEW_KEY(importId), 3_600, JSON.stringify({ owner: IMPORT_OWNER, data: cache }));
}

const failureOf = async (promise: Promise<unknown>): Promise<unknown> => {
    try {
        await promise;
    } catch (error) {
        return error;
    }
    throw new Error("The promise did not reject");
};

const movementCount = (importId: string) => prisma.itemStockMovement.count({ where: { posting_group_id: importId } });

describe("unrecoverable attempts (J06, S11, T07)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        itemIds = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("a stored row with another request_hash gives IDEMPOTENCY_CONFLICT, stops the attempt, and posts nothing", async () => {
        const importId = await executed();
        // One row of this import key exists with the hash of another request (S7d-2).
        await prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, warehouseId);
            await lockItemStockItems(tx, [itemIds["GOR-30"]!]);
            await postItemStockEntries(
                tx,
                [{ item_id: itemIds["GOR-30"]!, item_type: "FG", warehouse_id: warehouseId, stock_condition: "GOOD", delta: 3, idempotency_key: itemStockImportRowKey(importId, itemIds["GOR-30"]!) }],
                { posting_group_id: crypto.randomUUID(), actor: IMPORT_OWNER, reason: "Impor saldo awal", idempotency: { scope: "ITEM_STOCK_IMPORT", request_hash: "another-request-hash" } },
            );
        });

        const error = await failureOf(processItemStockImportJob(jobOf(importId)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("IDEMPOTENCY_CONFLICT");
        expect(await movementCount(importId)).toBe(0);
        const balance = await prisma.itemStockBalance.findMany({ where: { warehouse_id: warehouseId }, select: { item_id: true, qty: true } });
        expect(balance.map((row) => [row.item_id, row.qty.toFixed(0)])).toEqual([[itemIds["GOR-30"]!, "3"]]);
    });

    test("a preview whose entries changed after the fingerprint is unrecoverable and posts nothing (tampered preview)", async () => {
        const importId = await executed();
        await rewritePreview(importId, (entries) => {
            entries.find((entry) => entry.result === "VALID")!.qty = 999;
        }, false);

        const error = await failureOf(processItemStockImportJob(jobOf(importId)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(await movementCount(importId)).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { warehouse_id: warehouseId } })).toBe(0);
    });

    test("an invalid payload is unrecoverable and touches no row", async () => {
        const importId = await executed();

        const error = await failureOf(processItemStockImportJob({ data: { import_id: "not-a-uuid", type: "FG", actor_email: IMPORT_OWNER } }));
        const extra = await failureOf(processItemStockImportJob({ data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER, rows: [] } }));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(extra).toBeInstanceOf(UnrecoverableError);
        expect(await movementCount(importId)).toBe(0);
    });

    test("a missing preview is unrecoverable", async () => {
        const importId = await executed();
        await redisClient.del(IMPORT_PREVIEW_KEY(importId));

        const error = await failureOf(processItemStockImportJob(jobOf(importId)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(await movementCount(importId)).toBe(0);
    });

    test("a preview of another type is unrecoverable", async () => {
        const importId = await executed();

        const error = await failureOf(processItemStockImportJob({ data: { import_id: importId, type: "RM", actor_email: IMPORT_OWNER } }));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(await movementCount(importId)).toBe(0);
    });

    test("STOCK_QTY_INVALID of the ledger is unrecoverable and the chunk rolls back", async () => {
        const importId = await executed();
        // An FG quantity of 1.5 passes the fingerprint (it is honest) and fails the ledger (an FG whole number).
        await rewritePreview(importId, (entries) => {
            entries.filter((entry) => entry.result === "VALID").at(-1)!.qty = 1.5;
        }, true);

        const error = await failureOf(processItemStockImportJob(jobOf(importId)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("STOCK_QTY_INVALID");
        expect(await movementCount(importId)).toBe(0);
    });

    test("STOCK_QTY_OUT_OF_RANGE of the ledger is unrecoverable and the chunk rolls back", async () => {
        const importId = await executed();
        await rewritePreview(importId, (entries) => {
            entries.find((entry) => entry.result === "VALID")!.qty = 1e17;
        }, true);

        const error = await failureOf(processItemStockImportJob(jobOf(importId)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("STOCK_QTY_OUT_OF_RANGE");
        expect(await movementCount(importId)).toBe(0);
    });
});

describe("retryable attempts (J05)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        itemIds = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("a lock held by another import is a plain error, so BullMQ retries it", async () => {
        const importId = await executed();
        const other = crypto.randomUUID();
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), other);

        const error = await failureOf(processItemStockImportJob(jobOf(importId)));

        expect(error).toBeInstanceOf(Error);
        expect(error).not.toBeInstanceOf(UnrecoverableError);
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(other);
    });

    test("a database timeout and STOCK_POSTING_CONFLICT stay retryable; the three defects become unrecoverable", () => {
        const timeout = new Prisma.PrismaClientKnownRequestError("Transaction timeout", { code: "P2028", clientVersion: "test" });
        const conflict = new ConflictError("Saldo stok berubah bersamaan, coba lagi", "STOCK_POSTING_CONFLICT");
        const plain = new Error("connection reset");

        expect(toItemStockImportFailure(timeout)).toBe(timeout);
        expect(toItemStockImportFailure(conflict)).toBe(conflict);
        expect(toItemStockImportFailure(plain)).toBe(plain);
        for (const code of ["IDEMPOTENCY_CONFLICT", "STOCK_QTY_INVALID", "STOCK_QTY_OUT_OF_RANGE"]) {
            const mapped = toItemStockImportFailure(new ConflictError("x", code));
            expect(mapped).toBeInstanceOf(UnrecoverableError);
            expect((mapped as Error).message).toBe(code);
        }
        const unrecoverable = new UnrecoverableError("ITEM_STOCK_IMPORT_PAYLOAD_INVALID");
        expect(toItemStockImportFailure(unrecoverable)).toBe(unrecoverable);
    });
});

describe("the failed handler (J05, J10, S11, E04)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        itemIds = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("an unrecoverable error is final at the first attempt: FAILED, the fixed reason, and the lock freed", async () => {
        const importId = await executed();
        await rewritePreview(importId, (entries) => {
            entries.find((entry) => entry.result === "VALID")!.qty = 999;
        }, false);
        const error = (await failureOf(processItemStockImportJob(jobOf(importId)))) as Error;

        await recordItemStockImportFailure(failedJob(importId, 1), error);

        const status = await getStatus("FG", importId, IMPORT_OWNER);
        expect(status).toMatchObject({ state: "FAILED", failed_reason: GENERIC_REASON, total: 3, posted: 0, skipped: 0, failed: 0, rows: [] });
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    });

    test("a plain error before the last attempt writes nothing and keeps the lock", async () => {
        const importId = await executed();

        await recordItemStockImportFailure(failedJob(importId, 1), new Error("connection reset"));

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "QUEUED", failed_reason: null });
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(importId);
    });

    test("a plain error at the last attempt is final: FAILED, the fixed reason, never the raw error text", async () => {
        const importId = await executed();

        await recordItemStockImportFailure(failedJob(importId, 3), new Error("secret raw database text"));

        const status = await getStatus("FG", importId, IMPORT_OWNER);
        expect(status).toMatchObject({ state: "FAILED", failed_reason: GENERIC_REASON });
        expect(JSON.stringify(status)).not.toContain("secret raw database text");
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    });

    test("it keeps the counts and the rows of the last attempt and the posted rows stay", async () => {
        const file = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`, `${P}NOPE,4`];
        const importId = await executed(file);
        // The attempt ends after its only chunk committed: the status write after the chunk fails (a transient error).
        const hook = hookStatusWrites(async (nth) => {
            if (nth === 2) throw new Error("redis went away");
        });
        let error: Error;
        try {
            error = (await failureOf(processItemStockImportJob(jobOf(importId)))) as Error;
        } finally {
            hook.restore();
        }
        expect(await movementCount(importId)).toBe(2);

        await recordItemStockImportFailure(failedJob(importId, 3), error);

        const status = await getStatus("FG", importId, IMPORT_OWNER);
        // The last status write holds the baseline (1 skipped, 1 failed). The chunk committed after it, and its status
        // write failed. So the counts and the rows come from the attempt that the processor attached to its error.
        expect(status).toMatchObject({ state: "FAILED", failed_reason: GENERIC_REASON, total: 4, processed: 4, posted: 2, skipped: 1, failed: 1 });
        expect(status.rows).toEqual([{ row_number: 5, sku: `${P}NOPE`, result: "FAILED", message: "SKU tidak dikenal." }]);
    });

    test("it frees the lock by compare-and-delete: the lock of another import stays", async () => {
        const importId = await executed();
        const other = crypto.randomUUID();
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), other);

        await recordItemStockImportFailure(failedJob(importId, 3), new Error("x"));

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "FAILED" });
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(other);
    });

    test("the fixed reasons are the texts of ui.md → Messages, word for word", async () => {
        const ui = await Bun.file(new URL("../../../../../../../docs/modules/warehouse/item-stock/ui.md", import.meta.url)).text();

        expect(ui).toContain(`"${GENERIC_REASON}"`);
        expect(ui).toContain(`"${PREVIEW_REASON}"`);
        expect(ITEM_STOCK_IMPORT_FAILED_TEXT).toEqual({ GENERIC: GENERIC_REASON, PREVIEW_EXPIRED: PREVIEW_REASON });
    });

    test("a missing preview gives its own fixed reason", async () => {
        const importId = await executed();
        await redisClient.del(IMPORT_PREVIEW_KEY(importId));
        const error = (await failureOf(processItemStockImportJob(jobOf(importId)))) as Error;

        await recordItemStockImportFailure(failedJob(importId, 1), error);

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "FAILED", failed_reason: PREVIEW_REASON });
    });

    test("a status that expired is not written again, and the handler does not throw", async () => {
        const importId = await executed();
        await redisClient.del(`item-stock-import:status:${importId}`);

        await recordItemStockImportFailure(failedJob(importId, 3), new Error("x"));

        expect(await redisClient.get(`item-stock-import:status:${importId}`)).toBeNull();
    });

    test("a payload that fails its schema writes nothing and the handler does not throw", async () => {
        await recordItemStockImportFailure({ data: { import_id: "bad" }, attemptsMade: 3, opts: { attempts: 3 } }, new Error("x"));
    });
});

describe("the worker object (J01, J05)", () => {
    test("it listens on the item stock import queue with concurrency 1 and a lock duration of 60 s", async () => {
        const worker = createItemStockImportWorker();
        try {
            expect(worker.name).toBe(QUEUES.ITEM_STOCK_IMPORT);
            expect(worker.opts.concurrency).toBe(1);
            expect(worker.opts.lockDuration).toBe(60_000);
            expect(worker.listenerCount("failed")).toBeGreaterThanOrEqual(1);
        } finally {
            await worker.close();
        }
    });

    test("a real worker runs a tampered job once: FAILED with the fixed reason, the lock freed, no retry, no row", async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        itemIds = await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
        const importId = await executed();
        await rewritePreview(importId, (entries) => {
            entries.find((entry) => entry.result === "VALID")!.qty = 999;
        }, false);
        const worker = createItemStockImportWorker();
        try {
            // `execute` added the job already (jobId = import_id): the worker takes it.
            for (let wait = 0; wait < 100; wait++) {
                if ((await getStatus("FG", importId, IMPORT_OWNER)).state === "FAILED") break;
                await Bun.sleep(100);
            }
            const job = (await getItemStockImportQueue().getJob(importId))!;

            expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "FAILED", failed_reason: GENERIC_REASON });
            expect(job.attemptsMade).toBe(1);
            expect(await job.isFailed()).toBe(true);
            expect(await movementCount(importId)).toBe(0);
            expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
        } finally {
            await worker.close();
            await cleanupItemStock(P);
            await clearImportRedis();
            await getItemStockImportQueue().obliterate({ force: true });
        }
    });

    test("src/worker.ts registers it with attachWorkerLogging", async () => {
        const source = await Bun.file(new URL("../../../../worker.ts", import.meta.url)).text();

        expect(source).toContain("attachWorkerLogging(QUEUES.ITEM_STOCK_IMPORT, createItemStockImportWorker())");
    });
});
