import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { UnrecoverableError, type Worker } from "bullmq";
import { ResponseItemStockImportStatusSchema } from "@erp/shared/warehouse/item-stock/import/import.schema";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { execute, getStatus, preview } from "../../../../modules/application/warehouse/item-stock/import/import.service.js";
import { getItemStockImportQueue } from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.queue.js";
import {
    createItemStockImportWorker,
    processItemStockImportJob,
    recordItemStockImportFailure,
    toItemStockImportFailure,
} from "../../../../modules/application/warehouse/item-stock/import/queue/item-stock-import.worker.js";
import { ConflictError } from "../../../../lib/errors.js";
import { TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupOpnames, createItemOpnameRow, createPlanRow } from "../../stock-opname/fixtures.js";
import { cleanupItemStock } from "../stock.fixture.js";
import {
    clearImportRedis,
    csvFile,
    hookStatusWrites,
    IMPORT_LOCK_KEY,
    IMPORT_OWNER,
    IMPORT_STATUS_KEY,
    seedBulkFgItems,
    seedItems,
    seedWarehouse,
} from "./import.fixture.js";

// Item stock import and the opname freeze (S7c2; AB5, BR8; item-stock flow.md → Import worker (S7c2), api.md → Changed
// responses). The preview and the execute check the freeze with a plain read (advice, 409). The worker meets a new
// freeze in the ledger: the job fails once with the fixed `failed_reason`, no retry, and the committed chunks stay posted.

const P = "isz-";
const FROZEN_REASON = "Gudang sedang stock opname. Baris yang sudah diposting tetap tersimpan.";
const FILE = ["SKU,QTY", `${P}GOR-30,12`, `${P}KTB-OTB,8`, `${P}NEW-1,`];
const sku = (n: number): string => `${P}B-${String(n).padStart(6, "0")}`;
const bulkLines = (): string[] => ["SKU,QTY", ...Array.from({ length: 501 }, (_, index) => `${sku(index + 1)},1`)];

let warehouseId = "";

const jobOf = (importId: string) => ({ data: { import_id: importId, type: "FG", actor_email: IMPORT_OWNER } });
const finalJob = (importId: string, attemptsMade = 1) => ({
    data: { import_id: importId, type: "FG" as const, actor_email: IMPORT_OWNER },
    attemptsMade,
    opts: { attempts: 3 },
});
const movementCount = (importId: string) => prisma.itemStockMovement.count({ where: { posting_group_id: importId } });
const previewFg = (lines = FILE) => preview("FG", csvFile(lines), { location_slug: `${P}gfg-sby` }, IMPORT_OWNER);
const freeze = (status: "COUNTING" | "COUNTED" | "WAITING_APPROVAL" = "COUNTING") =>
    createItemOpnameRow({ warehouseId, pjId: TEST_SUPERADMIN_ID, status });
const previewKeys = () => redisClient.keys("item-stock-import:preview:*");

async function failureOf(promise: Promise<unknown>): Promise<Error> {
    try {
        await promise;
    } catch (error) {
        return error as Error;
    }
    throw new Error("The promise did not reject");
}

async function resetAll(): Promise<void> {
    await cleanupOpnames(P);
    await cleanupItemStock(P);
    await clearImportRedis();
    await getItemStockImportQueue().obliterate({ force: true });
}

describe("import preview and execute under a freeze (AB5)", () => {
    beforeEach(async () => {
        await resetAll();
        warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(resetAll);

    test.each(["COUNTING", "COUNTED", "WAITING_APPROVAL"] as const)("the preview answers 409 STOCK_WAREHOUSE_FROZEN in %s and stores nothing", async (status) => {
        await freeze(status);

        await expect(previewFg()).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await previewKeys()).toEqual([]);
    });

    test("an active LEGACY opname freezes the preview too", async () => {
        await createPlanRow({ warehouseId, pjId: TEST_SUPERADMIN_ID, status: "COUNTING" });

        await expect(previewFg()).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });
    });

    test("the preview works for a PLANNED, POSTED, or CANCELLED opname", async () => {
        await freeze("COUNTING");
        await prisma.stockOpname.updateMany({ where: { warehouse_id: warehouseId }, data: { status: "POSTED" } });

        const result = await previewFg();

        expect(result.counts.valid).toBe(2);
    });

    test("the execute answers 409 STOCK_WAREHOUSE_FROZEN after the freeze began, and writes no status, no lock, and no job", async () => {
        const { import_id } = await previewFg();
        await freeze();

        await expect(execute("FG", import_id, IMPORT_OWNER)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_WAREHOUSE_FROZEN" });

        expect(await redisClient.exists(IMPORT_STATUS_KEY(import_id))).toBe(0);
        expect(await redisClient.exists(IMPORT_LOCK_KEY("FG", warehouseId))).toBe(0);
        expect(await getItemStockImportQueue().getJobs()).toEqual([]);
    });

    test("the execute still answers the stored state of an import that was queued before the freeze", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        await freeze();

        expect(await execute("FG", import_id, IMPORT_OWNER)).toEqual({ import_id, state: "QUEUED" });
    });
});

describe("the worker meets a new freeze (flow.md → Import worker (S7c2) 3 to 6)", () => {
    beforeEach(async () => {
        await resetAll();
        warehouseId = await seedWarehouse(P, "gfg-sby");
        await seedItems(P, "FG", ["GOR-30", "KTB-OTB", "NEW-1"]);
    });
    afterEach(() => clearImportRedis());
    afterAll(resetAll);

    test("STOCK_WAREHOUSE_FROZEN of the ledger is an UnrecoverableError", () => {
        const failure = toItemStockImportFailure(new ConflictError("frozen", "STOCK_WAREHOUSE_FROZEN"));

        expect(failure).toBeInstanceOf(UnrecoverableError);
        expect((failure as Error).message).toBe("STOCK_WAREHOUSE_FROZEN");
    });

    test("an attempt at a Warehouse frozen after the execute posts nothing and fails for good with the fixed failed_reason", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        await freeze();

        const error = await failureOf(processItemStockImportJob(jobOf(import_id)));
        await recordItemStockImportFailure(finalJob(import_id, 1), error);

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(error.message).toBe("STOCK_WAREHOUSE_FROZEN");
        expect(await movementCount(import_id)).toBe(0);
        const status = await getStatus("FG", import_id, IMPORT_OWNER);
        expect(ResponseItemStockImportStatusSchema.safeParse(status).success).toBe(true);
        expect(status).toMatchObject({ state: "FAILED", failed_reason: FROZEN_REASON, posted: 0 });
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    });

    test("the freeze begins after chunk 1: chunk 1 stays posted, the job fails at attempt 1, and the lock is freed", async () => {
        await seedBulkFgItems(P, "B", 501);
        const { import_id } = await previewFg(bulkLines());
        await execute("FG", import_id, IMPORT_OWNER);
        // Write 2 is the status write after chunk 1: the opname starts when chunk 1 is committed.
        const hook = hookStatusWrites(async (write) => {
            if (write === 2) await freeze();
        });
        let error: Error;
        try {
            error = await failureOf(processItemStockImportJob(jobOf(import_id)));
        } finally {
            hook.restore();
        }
        await recordItemStockImportFailure(finalJob(import_id, 1), error);

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect(await movementCount(import_id)).toBe(500);
        expect(await getStatus("FG", import_id, IMPORT_OWNER)).toMatchObject({
            state: "FAILED", failed_reason: FROZEN_REASON, total: 501, processed: 500, posted: 500, skipped: 0, failed: 0,
        });
        expect(await redisClient.get(IMPORT_LOCK_KEY("FG", warehouseId))).toBeNull();
    }, 120_000);

    test("a real worker ends the job FAILED after one attempt: BullMQ does not retry it", async () => {
        const { import_id } = await previewFg();
        await execute("FG", import_id, IMPORT_OWNER);
        await freeze();
        // The worker starts after the freeze, so the job cannot run before it.
        const worker: Worker = createItemStockImportWorker();
        try {
            let status = await getStatus("FG", import_id, IMPORT_OWNER);
            for (let wait = 0; wait < 100 && status.state !== "FAILED"; wait += 1) {
                await Bun.sleep(100);
                status = await getStatus("FG", import_id, IMPORT_OWNER);
            }

            expect(status).toMatchObject({ state: "FAILED", failed_reason: FROZEN_REASON, posted: 0 });
            const job = await getItemStockImportQueue().getJob(import_id);
            expect(job?.attemptsMade).toBe(1);
            expect(await job?.getState()).toBe("failed");
        } finally {
            await worker.close();
        }
    }, 30_000);
});
