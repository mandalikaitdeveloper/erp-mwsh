import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { createFGSheetSyncWorker, handleWorkerFailed, handleWorkerCompleted } from "../../../../modules/application/inventory/fg/sheet/sheet.worker.js";

const FG_UUID = "aaaaaaaa-bbbb-cccc-dddd-000000000001";
const OTHER_UUID = "aaaaaaaa-bbbb-cccc-dddd-000000000002";

async function cleanupWorker() {
    await prisma.fGSheetSyncFailure.deleteMany({ where: { fg_id: { in: [FG_UUID, OTHER_UUID] } } });
}

beforeEach(cleanupWorker);
afterEach(cleanupWorker);

describe("createFGSheetSyncWorker", () => {
    test("returns a Worker instance", () => {
        const worker = createFGSheetSyncWorker();
        expect(worker).toBeDefined();
        expect(typeof worker.close).toBe("function");
        void worker.close();
    });
});

describe("handleWorkerFailed", () => {
    test("creates failure record only when attempts are exhausted (attemptsMade >= maxAttempts)", async () => {
        const mockJob = {
            data: { action: "upsert", fgId: FG_UUID },
            attemptsMade: 3,
            opts: { attempts: 3 },
        } as any;

        await handleWorkerFailed(mockJob, new Error("Google API error"));

        const record = await prisma.fGSheetSyncFailure.findFirst({ where: { fg_id: FG_UUID } });
        expect(record).not.toBeNull();
        expect(record?.action).toBe("upsert");
        expect(record?.attempt_count).toBe(3);
        expect(record?.error_message).toBe("Google API error");
    });

    test("does NOT create record when attempts not yet exhausted", async () => {
        const mockJob = {
            data: { action: "upsert", fgId: FG_UUID },
            attemptsMade: 1,
            opts: { attempts: 3 },
        } as any;

        await handleWorkerFailed(mockJob, new Error("transient error"));

        const record = await prisma.fGSheetSyncFailure.findFirst({ where: { fg_id: FG_UUID } });
        expect(record).toBeNull();
    });

    test("truncates error message to 4000 chars", async () => {
        const mockJob = {
            data: { action: "upsert", fgId: FG_UUID },
            attemptsMade: 3,
            opts: { attempts: 3 },
        } as any;
        const longError = "x".repeat(5000);

        await handleWorkerFailed(mockJob, new Error(longError));

        const record = await prisma.fGSheetSyncFailure.findFirst({ where: { fg_id: FG_UUID } });
        expect(record?.error_message.length).toBe(4000);
    });

    test("handleWorkerFailed ignores resync_all jobs", async () => {
        const job = { data: { action: "resync_all" }, attemptsMade: 3, opts: { attempts: 3 } } as any;
        await handleWorkerFailed(job, new Error("boom"));
        const count = await prisma.fGSheetSyncFailure.count({ where: { fg_id: { in: [FG_UUID, OTHER_UUID] } } });
        expect(count).toBe(0);
    });
});


describe("handleWorkerCompleted", () => {
    test("resolves failures for the completed fg_id only", async () => {
        await prisma.fGSheetSyncFailure.createMany({
            data: [
                { fg_id: FG_UUID,    action: "upsert", error_message: "e", attempt_count: 3, last_attempted_at: new Date() },
                { fg_id: OTHER_UUID, action: "upsert", error_message: "e", attempt_count: 3, last_attempted_at: new Date() },
            ],
        });

        const mockJob = { data: { action: "upsert", fgId: FG_UUID } } as any;
        await handleWorkerCompleted(mockJob);

        const resolved   = await prisma.fGSheetSyncFailure.findFirst({ where: { fg_id: FG_UUID } });
        const unresolved = await prisma.fGSheetSyncFailure.findFirst({ where: { fg_id: OTHER_UUID } });

        expect(resolved?.resolved_at).not.toBeNull();
        expect(unresolved?.resolved_at).toBeNull();
    });
});
