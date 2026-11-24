import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Queue } from "bullmq";
import { prisma } from "../../config/prisma.js";
import { bullConnection, QUEUES } from "../../config/queue.js";
import { redisClient } from "../../config/redis.js";
import {
    SHEET_FAILURE_JOB_NAMES,
    sheetFailureLockKey,
} from "../../queues/sheet-failure-cleanup.queue.js";
import {
    bootstrapSheetFailureCleanup,
    sheetFailureCleanupProcessor,
} from "../../queues/sheet-failure-cleanup.processor.js";
import { flushRedis } from "../setup.js";

// BR9, AC16, ADR 0012 rules 4 and 5 (docs/plans/2026-11-24-data-retention.md): one processor, one job name
// per owning table, one lock per job name, and a daily bootstrap of three entries at 03:30 Asia/Jakarta.
const DAY = 86_400_000;
const OLD = new Date(Date.now() - 31 * DAY);

const cleanupTables = async () => {
    await prisma.fGSheetSyncFailure.deleteMany();
    await prisma.rawMaterialSheetSyncFailure.deleteMany();
    await prisma.supplierSheetSyncFailure.deleteMany();
};

const seedOneOldRowInEachTable = async () => {
    const failure = { action: "upsert", error_message: "sheet tidak tersedia", attempt_count: 3, last_attempted_at: new Date(), resolved_at: OLD };
    await prisma.fGSheetSyncFailure.create({ data: { ...failure, fg_id: crypto.randomUUID() } });
    await prisma.rawMaterialSheetSyncFailure.create({ data: { ...failure, raw_material_id: crypto.randomUUID() } });
    await prisma.supplierSheetSyncFailure.create({ data: { ...failure, supplier_id: 991_001, is_fragrance: false } });
};

const queue = new Queue(QUEUES.SHEET_FAILURE_CLEANUP, { connection: bullConnection });

beforeEach(async () => {
    await cleanupTables();
    await flushRedis();
});

afterEach(async () => {
    await cleanupTables();
});

afterAll(async () => {
    await queue.close();
});

describe("sheetFailureCleanupProcessor (BR9, AC16)", () => {
    test("the fg job deletes the fg row and leaves the rm and supplier rows", async () => {
        await seedOneOldRowInEachTable();

        const result = await sheetFailureCleanupProcessor({ id: "job-fg", name: "fg" });

        expect(result).toEqual({ deleted: 1, batches: 1, interrupted: false, skipped: false });
        expect(await prisma.fGSheetSyncFailure.count()).toBe(0);
        expect(await prisma.rawMaterialSheetSyncFailure.count()).toBe(1);
        expect(await prisma.supplierSheetSyncFailure.count()).toBe(1);
    });

    test("the rm job deletes the rm row and leaves the fg and supplier rows", async () => {
        await seedOneOldRowInEachTable();

        const result = await sheetFailureCleanupProcessor({ id: "job-rm", name: "rm" });

        expect(result).toEqual({ deleted: 1, batches: 1, interrupted: false, skipped: false });
        expect(await prisma.rawMaterialSheetSyncFailure.count()).toBe(0);
        expect(await prisma.fGSheetSyncFailure.count()).toBe(1);
        expect(await prisma.supplierSheetSyncFailure.count()).toBe(1);
    });

    test("the supplier job deletes the supplier row of both is_fragrance values", async () => {
        await seedOneOldRowInEachTable();
        await prisma.supplierSheetSyncFailure.create({
            data: { supplier_id: 991_002, is_fragrance: true, action: "upsert", error_message: "x", attempt_count: 3, last_attempted_at: new Date(), resolved_at: OLD },
        });

        const result = await sheetFailureCleanupProcessor({ id: "job-supplier", name: "supplier" });

        expect(result).toEqual({ deleted: 2, batches: 1, interrupted: false, skipped: false });
        expect(await prisma.supplierSheetSyncFailure.count()).toBe(0);
        expect(await prisma.fGSheetSyncFailure.count()).toBe(1);
    });

    test("an unknown job name throws and deletes nothing", async () => {
        await seedOneOldRowInEachTable();

        await expect(sheetFailureCleanupProcessor({ id: "job-x", name: "warehouse" })).rejects.toThrow(/Unknown sheet failure cleanup job/);
        expect(await prisma.fGSheetSyncFailure.count()).toBe(1);
        expect(await prisma.rawMaterialSheetSyncFailure.count()).toBe(1);
    });

    test("a lock held by another run skips the job and deletes nothing", async () => {
        await seedOneOldRowInEachTable();
        await redisClient.set(sheetFailureLockKey("fg"), "other-run", "EX", 600);

        const result = await sheetFailureCleanupProcessor({ id: "job-fg", name: "fg" });

        expect(result).toEqual({ deleted: 0, batches: 0, interrupted: false, skipped: true });
        expect(await prisma.fGSheetSyncFailure.count()).toBe(1);
        expect(await redisClient.get(sheetFailureLockKey("fg"))).toBe("other-run");
    });

    // Finding 2 of the security review: the run renews its own lock before every batch. A renewal that no longer
    // matches the token stops the run, so a lost lock cannot keep deleting.
    test("a lock taken by another token after the first batch stops the run", async () => {
        await prisma.fGSheetSyncFailure.createMany({
            data: Array.from({ length: 1_500 }, () => ({
                fg_id: crypto.randomUUID(),
                action: "upsert",
                error_message: "sheet tidak tersedia",
                attempt_count: 3,
                last_attempted_at: new Date(),
                resolved_at: OLD,
            })),
        });
        // The first renewal succeeds; every later one answers "not ours".
        let renewals = 0;
        const evalSpy = spyOn(redisClient, "eval").mockImplementation(
            (async (script: string) => {
                if (!String(script).includes("pexpire")) return 0;
                renewals += 1;
                return renewals <= 1 ? 1 : 0;
            }) as never,
        );

        try {
            const result = await sheetFailureCleanupProcessor({ id: "job-fg", name: "fg" });

            expect(result).toEqual({ deleted: 1_000, batches: 1, interrupted: true, skipped: false });
            expect(await prisma.fGSheetSyncFailure.count()).toBe(500);
        } finally {
            evalSpy.mockRestore();
        }
    });

    test("the job releases its own lock after the run", async () => {
        await seedOneOldRowInEachTable();

        await sheetFailureCleanupProcessor({ id: "job-rm", name: "rm" });

        expect(await redisClient.get(sheetFailureLockKey("rm"))).toBeNull();
    });
});

describe("bootstrapSheetFailureCleanup (J09, ADR 0012)", () => {
    test("adds one daily entry per table at 03:30 Asia/Jakarta", async () => {
        await bootstrapSheetFailureCleanup();

        const entries = await queue.getRepeatableJobs();
        expect(entries.map((entry) => entry.name).sort()).toEqual([...SHEET_FAILURE_JOB_NAMES].sort());
        for (const entry of entries) {
            expect(entry.pattern).toBe("30 3 * * *");
            expect(entry.tz).toBe("Asia/Jakarta");
        }
    });

    test("a second bootstrap keeps exactly three entries", async () => {
        await bootstrapSheetFailureCleanup();
        await bootstrapSheetFailureCleanup();

        expect((await queue.getRepeatableJobs()).length).toBe(3);
    });
});
