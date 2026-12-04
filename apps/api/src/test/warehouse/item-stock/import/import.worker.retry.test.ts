import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ResponseItemStockImportStatusSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import { processItemStockImportJob } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { cleanupItemStock } from "../stock.fixture.js";
import {
    clearImportRedis,
    csvFile,
    hookStatusWrites,
    IMPORT_LOCK_KEY,
    IMPORT_OWNER,
    seedBulkFgItems,
    seedItems,
    seedWarehouse,
} from "./import.fixture.js";

// Item stock import worker, retry side (AC70 part 2, AC89; BR43, BR44, BR45, BR46; N3, S7d-1, design review r2 F2).
// These tests cover the order of the chunk that T10 wrote: the key lookup before the Warehouse check before the BR43
// query. A transient error after a committed chunk stops the attempt, and the next attempt must count the rows of the
// first attempt as posted and add no movement. The proof of value is the mutation check of the plan (N5).

const P = "iwr-";
const WAREHOUSE_TEXT = "Gudang tidak dapat dipakai.";
const UNKNOWN_TEXT = "SKU tidak dikenal.";

let warehouseId = "";

// A non-final attempt of three: a retryable error keeps the lock (Q8, BR45). Without attempt data the job counts as one attempt.
const jobOf = (importId: string) => ({ data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER }, attemptsMade: 0, opts: { attempts: 3 } });
const sku = (tag: string, n: number): string => `${P}${tag}-${String(n).padStart(6, "0")}`;
const movementCount = (importId: string) => prisma.itemStockMovement.count({ where: { posting_group_id: importId } });

// Runs one attempt and returns the error it threw, or null when it ended.
async function attempt(importId: string): Promise<Error | null> {
    try {
        await processItemStockImportJob(jobOf(importId));
        return null;
    } catch (error) {
        return error as Error;
    }
}

describe("retry after a committed chunk", () => {
    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    test("501 rows: the worker stops after chunk 1, the retry gives 501 posted, 0 skipped, 0 failed (AC70 part 2)", async () => {
        await seedBulkFgItems(P, "B", 501);
        const lines = ["SKU,QTY", ...Array.from({ length: 501 }, (_, index) => `${sku("B", index + 1)},1`)];
        const { import_id } = await preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
        expect(await execute("FG", import_id, IMPORT_OWNER)).toEqual({ import_id, state: "QUEUED" });

        // Write 2 is the status write after chunk 1 committed: the attempt stops there.
        const hook = hookStatusWrites(async (nth) => {
            if (nth === 2) throw new Error("transient error after chunk 1");
        });
        let first: Error | null;
        try {
            first = await attempt(import_id);
        } finally {
            hook.restore();
        }

        expect(first?.message).toBe("transient error after chunk 1");
        expect(await movementCount(import_id)).toBe(500);
        // A retry keeps the lock of this import: it holds the value of the import id.
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(import_id);

        expect(await attempt(import_id)).toBeNull();

        const status = await getStatus("FG", import_id, IMPORT_OWNER);
        expect(ResponseItemStockImportStatusSchema.safeParse(status).success).toBe(true);
        expect(status).toMatchObject({ state: "DONE", total: 501, processed: 501, posted: 501, skipped: 0, failed: 0, rows: [] });
        expect(await movementCount(import_id)).toBe(501);
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    }, 120_000);

    test("a third attempt after DONE adds no movement and keeps the counts (the same import id)", async () => {
        await seedBulkFgItems(P, "B", 501);
        const lines = ["SKU,QTY", ...Array.from({ length: 501 }, (_, index) => `${sku("B", index + 1)},1`)];
        const { import_id } = await preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
        await execute("FG", import_id, IMPORT_OWNER);
        expect(await attempt(import_id)).toBeNull();

        // A redelivery of a finished job (a stalled job that came back) takes the same path again.
        expect(await attempt(import_id)).toBeNull();

        expect(await getStatus("FG", import_id, IMPORT_OWNER)).toMatchObject({ state: "DONE", posted: 501, skipped: 0, failed: 0 });
        expect(await movementCount(import_id)).toBe(501);
    }, 120_000);
});

describe("505 rows and a Warehouse in Trash (AC89, BR45, BR46)", () => {
    // 502 valid rows (QTY 1), 1 row with an empty QTY, and 2 rows with an unknown SKU. Chunk 1 holds valid rows 1 to 500,
    // chunk 2 holds valid rows 501 and 502 (file rows 502 and 503).
    const FILE_ROWS = (): string[] => [
        "SKU,QTY",
        ...Array.from({ length: 502 }, (_, index) => `${sku("G", index + 1)},1`),
        `${P}EMPTY,`,
        `${P}NOPE-1,5`,
        `${P}NOPE-2,5`,
    ];
    const EXPECTED_ROWS = [
        { row_number: 502, sku: sku("G", 501), result: "FAILED" as const, message: WAREHOUSE_TEXT },
        { row_number: 503, sku: sku("G", 502), result: "FAILED" as const, message: WAREHOUSE_TEXT },
        { row_number: 505, sku: `${P}NOPE-1`, result: "FAILED" as const, message: UNKNOWN_TEXT },
        { row_number: 506, sku: `${P}NOPE-2`, result: "FAILED" as const, message: UNKNOWN_TEXT },
    ];

    beforeEach(async () => {
        await cleanupItemStock(P);
        await clearImportRedis();
        await getItemStockImportQueue().obliterate({ force: true });
        warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedBulkFgItems(P, "G", 502);
        await seedItems(P, "FG", ["EMPTY"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(async () => {
        await cleanupItemStock(P);
        await getItemStockImportQueue().obliterate({ force: true });
    });

    const trashWarehouse = () => prisma.warehouse.update({ where: { id: warehouseId }, data: { deleted_at: new Date() } });

    test("the Warehouse goes to Trash after chunk 1: 500 posted, 1 skipped, 4 failed, rows[] holds the 4 failed rows", async () => {
        const { import_id } = await preview("FG", csvFile(FILE_ROWS()), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
        expect(await execute("FG", import_id, IMPORT_OWNER)).toEqual({ import_id, state: "QUEUED" });

        // Write 2 follows the commit of chunk 1: the Warehouse goes to Trash there, before chunk 2 starts.
        const hook = hookStatusWrites(async (nth) => {
            if (nth === 2) await trashWarehouse();
        });
        try {
            expect(await attempt(import_id)).toBeNull();
        } finally {
            hook.restore();
        }

        const status = await getStatus("FG", import_id, IMPORT_OWNER);
        expect(ResponseItemStockImportStatusSchema.safeParse(status).success).toBe(true);
        expect(status).toMatchObject({ state: "DONE", total: 505, processed: 505, posted: 500, skipped: 1, failed: 4 });
        expect(status.posted + status.skipped + status.failed).toBe(status.total);
        expect(status.rows).toEqual(EXPECTED_ROWS);
        // The empty-QTY row has no reason, so it is not in rows[].
        expect(status.rows.some((row) => row.sku === `${P}EMPTY`)).toBe(false);
        expect(await movementCount(import_id)).toBe(500);
    }, 120_000);

    test("a retry after a forced error after chunk 2 adds no movement and keeps 500 posted, 1 skipped, 4 failed (retry after Warehouse Trash)", async () => {
        const { import_id } = await preview("FG", csvFile(FILE_ROWS()), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
        await execute("FG", import_id, IMPORT_OWNER);

        // Write 2: the Warehouse goes to Trash after chunk 1. Write 3: the status write after chunk 2 fails (a transient error).
        const hook = hookStatusWrites(async (nth) => {
            if (nth === 2) await trashWarehouse();
            if (nth === 3) throw new Error("transient error after chunk 2");
        });
        let first: Error | null;
        try {
            first = await attempt(import_id);
        } finally {
            hook.restore();
        }
        expect(first?.message).toBe("transient error after chunk 2");
        expect(await movementCount(import_id)).toBe(500);

        // Attempt 2: the key lookup finds the 500 movements before the Warehouse check, so they count as posted again.
        expect(await attempt(import_id)).toBeNull();

        const status = await getStatus("FG", import_id, IMPORT_OWNER);
        expect(status).toMatchObject({ state: "DONE", total: 505, processed: 505, posted: 500, skipped: 1, failed: 4 });
        expect(status.rows).toEqual(EXPECTED_ROWS);
        expect(await movementCount(import_id)).toBe(500);
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    }, 120_000);
});
