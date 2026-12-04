import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { UnrecoverableError } from "bullmq";
import { ResponseItemStockImportStatusSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { lockItemStockItems, lockItemStockWarehouse, postItemStockEntries } from "../../../../lib/item-stock-ledger.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { itemStockImportRowKey } from "../../../../modules/application/warehouse/item-stock/import/import-chunk.shared.js";
import { buildItemStockImportFingerprint } from "../../../../modules/application/warehouse/item-stock/import/import-preview.shared.js";
import { ItemStockImportPreviewCacheSchema } from "../../../../modules/application/warehouse/item-stock/import/import.schema.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import {
    processItemStockImportJob,
    recordItemStockImportFailure,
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
    seedBulkFgItems,
    seedItems,
    seedWarehouse,
} from "./import.fixture.js";

// Item stock import: the final status after the last failed attempt (flow.md → Import (S7d) → Failure, Request hash;
// J03, J05, T08; CODE review be r1, S5-F1 and S5-F2). Each test runs the real chain: the processor throws, then the
// `failed` handler gets that error object, as BullMQ hands it. The movements in Postgres are the truth of `posted`.

const P = "iwx-";
const GENERIC_REASON = "Import gagal diproses. Baris yang sudah diposting tetap tersimpan. Hubungi admin jika masalah berlanjut.";
const FILE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`];

let warehouseId = "";
let itemIds: Record<string, string> = {};

// A non-final attempt of three: a retryable error keeps the lock, as in production (Q8, BR45).
const jobOf = (importId: string) => ({ data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER }, attemptsMade: 0, opts: { attempts: 3 } });
const finalJob = (importId: string) => ({
    data: { import_id: importId, type: "FG" as const, actor_email: IMPORT_OWNER },
    attemptsMade: 3,
    opts: { attempts: 3 },
});
const sku = (tag: string, n: number): string => `${P}${tag}-${String(n).padStart(6, "0")}`;
const movementCount = (importId: string) => prisma.itemStockMovement.count({ where: { posting_group_id: importId } });

// The preview and the execute run first, so the status is QUEUED and the lock is taken, as in production.
async function executed(lines = FILE): Promise<string> {
    const { import_id } = await preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
    await execute("FG", import_id, IMPORT_OWNER);
    return import_id;
}

// Runs one attempt and returns the error it threw. The attempt must throw.
async function failingAttempt(importId: string): Promise<Error> {
    try {
        await processItemStockImportJob(jobOf(importId));
    } catch (error) {
        return error as Error;
    }
    throw new Error("The attempt did not throw");
}

// An attempt where the status write number `nth` throws, so the attempt ends there. The hook is gone when this returns.
async function attemptFailingAtStatusWrite(importId: string, nth: number, message: string): Promise<Error> {
    const hook = hookStatusWrites(async (write) => {
        if (write === nth) throw new Error(message);
    });
    try {
        return await failingAttempt(importId);
    } finally {
        hook.restore();
    }
}

const bulkLines = (): string[] => ["SKU,QTY", ...Array.from({ length: 501 }, (_, index) => `${sku("B", index + 1)},1`)];

describe("the final status counts the committed chunks (S5-F1, J03)", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedBulkFgItems(P, "B", 501);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("chunk 1 committed, the retry fails before its first chunk: the final FAILED status shows the 500 posted rows", async () => {
        const importId = await executed(bulkLines());
        // Attempt 1: write 2 is the status write after chunk 1, so chunk 1 (500 rows) is committed.
        await attemptFailingAtStatusWrite(importId, 2, "transient error after chunk 1");
        expect(await movementCount(importId)).toBe(500);
        // Attempt 2: write 1 is the baseline write before its first chunk. The attempt ends with the baseline counts (posted 0).
        const last = await attemptFailingAtStatusWrite(importId, 1, "transient error before chunk 1");
        expect(await movementCount(importId)).toBe(500);

        await recordItemStockImportFailure(finalJob(importId), last);

        const status = await getStatus("FG", importId, IMPORT_OWNER);
        expect(ResponseItemStockImportStatusSchema.safeParse(status).success).toBe(true);
        expect(status).toMatchObject({ state: "FAILED", failed_reason: GENERIC_REASON, total: 501, processed: 500, posted: 500, skipped: 0, failed: 0, rows: [] });
        expect(await movementCount(importId)).toBe(500);
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    }, 120_000);

    test("chunk 1 committed, the retry meets the lock of another import before it sets its counts: the final status shows the 500 posted rows", async () => {
        const importId = await executed(bulkLines());
        await attemptFailingAtStatusWrite(importId, 2, "transient error after chunk 1");
        expect(await movementCount(importId)).toBe(500);
        // The lock of this import is gone and another import holds it: attempt 2 throws before it sets its counts.
        await redisClient.set(IMPORT_LOCK_KEY("FG", warehouseId), crypto.randomUUID());
        const last = await failingAttempt(importId);

        await recordItemStockImportFailure(finalJob(importId), last);

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "FAILED", total: 501, processed: 500, posted: 500, skipped: 0, failed: 0 });
    }, 120_000);
});

describe("the final status after a defect (S5-F2, T08)", () => {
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

    test("a stored key with another request_hash: IDEMPOTENCY_CONFLICT, then FAILED with 0 posted, the foreign movement alone, the lock freed", async () => {
        const importId = await executed();
        await prisma.$transaction(async (tx) => {
            await lockItemStockWarehouse(tx, warehouseId);
            await lockItemStockItems(tx, [itemIds["GOR-30"]!]);
            await postItemStockEntries(
                tx,
                [{ item_id: itemIds["GOR-30"]!, item_type: "FG", warehouse_id: warehouseId, stock_condition: "GOOD", delta: 3, idempotency_key: itemStockImportRowKey(importId, itemIds["GOR-30"]!) }],
                { posting_group_id: crypto.randomUUID(), actor: IMPORT_OWNER, reason: "Impor saldo awal", idempotency: { scope: "ITEM_STOCK_IMPORT", request_hash: "another-request-hash" } },
            );
        });

        const error = await failingAttempt(importId);
        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(error.message).toBe("IDEMPOTENCY_CONFLICT");
        await recordItemStockImportFailure(finalJob(importId), error);

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "FAILED", failed_reason: GENERIC_REASON, total: 3, processed: 1, posted: 0, skipped: 1, failed: 0 });
        expect(await movementCount(importId)).toBe(0);
        const balances = await prisma.itemStockBalance.findMany({ where: { warehouse_id: warehouseId }, select: { item_id: true, qty: true } });
        expect(balances.map((row) => [row.item_id, row.qty.toFixed(0)])).toEqual([[itemIds["GOR-30"]!, "3"]]);
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    });

    test("a stored preview whose fingerprint no longer matches: FAILED with 0 posted, no movement, no balance, the lock freed", async () => {
        const importId = await executed();
        const stored = await readStoredPreview(importId);
        const cache = ItemStockImportPreviewCacheSchema.parse(stored!.data);
        const fingerprint = buildItemStockImportFingerprint(cache.entries);
        cache.entries.find((entry) => entry.result === "VALID")!.qty = 999;
        expect(buildItemStockImportFingerprint(cache.entries)).not.toBe(fingerprint);
        // The stored fingerprint stays: the entries changed after it was computed.
        await redisClient.setex(IMPORT_PREVIEW_KEY(importId), 3_600, JSON.stringify({ owner: IMPORT_OWNER, data: cache }));

        const error = await failingAttempt(importId);
        expect(error).toBeInstanceOf(UnrecoverableError);
        await recordItemStockImportFailure(finalJob(importId), error);

        expect(await getStatus("FG", importId, IMPORT_OWNER)).toMatchObject({ state: "FAILED", failed_reason: GENERIC_REASON, total: 3, posted: 0 });
        expect(await movementCount(importId)).toBe(0);
        expect(await prisma.itemStockBalance.count({ where: { warehouse_id: warehouseId } })).toBe(0);
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    });
});
