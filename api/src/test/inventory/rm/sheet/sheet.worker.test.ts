import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { createRMSheetSyncWorker, handleWorkerFailed, handleWorkerCompleted } from "../../../../modules/application/inventory/rm/sheet/sheet.worker.js";

const RM_UUID = "aaaaaaaa-bbbb-cccc-dddd-000000000001";
const OTHER_UUID = "aaaaaaaa-bbbb-cccc-dddd-000000000002";

async function cleanupWorker() {
    await prisma.rawMaterialSheetSyncFailure.deleteMany({ where: { raw_material_id: { in: [RM_UUID, OTHER_UUID] } } });
}

beforeEach(cleanupWorker);
afterEach(cleanupWorker);

describe("createRMSheetSyncWorker", () => {
    test("returns a Worker instance", () => {
        const worker = createRMSheetSyncWorker();
        expect(worker).toBeDefined();
        expect(typeof worker.close).toBe("function");
        void worker.close();
    });
});

describe("handleWorkerFailed", () => {
    test("creates failure record only when attempts are exhausted (attemptsMade >= maxAttempts)", async () => {
        const mockJob = {
            data: { action: "upsert", rawMaterialId: RM_UUID },
            attemptsMade: 3,
            opts: { attempts: 3 },
        } as any;

        await handleWorkerFailed(mockJob, new Error("Google API error"));

        const record = await prisma.rawMaterialSheetSyncFailure.findFirst({ where: { raw_material_id: RM_UUID } });
        expect(record).not.toBeNull();
        expect(record?.action).toBe("upsert");
        expect(record?.attempt_count).toBe(3);
        expect(record?.error_message).toBe("Google API error");
    });

    test("does NOT create record when attempts not yet exhausted", async () => {
        const mockJob = {
            data: { action: "upsert", rawMaterialId: RM_UUID },
            attemptsMade: 1,
            opts: { attempts: 3 },
        } as any;

        await handleWorkerFailed(mockJob, new Error("transient error"));

        const record = await prisma.rawMaterialSheetSyncFailure.findFirst({ where: { raw_material_id: RM_UUID } });
        expect(record).toBeNull();
    });

    test("truncates error message to 4000 chars", async () => {
        const mockJob = {
            data: { action: "upsert", rawMaterialId: RM_UUID },
            attemptsMade: 3,
            opts: { attempts: 3 },
        } as any;
        const longError = "x".repeat(5000);

        await handleWorkerFailed(mockJob, new Error(longError));

        const record = await prisma.rawMaterialSheetSyncFailure.findFirst({ where: { raw_material_id: RM_UUID } });
        expect(record?.error_message.length).toBe(4000);
    });

    test("handleWorkerFailed ignores resync_all jobs", async () => {
        const job = { data: { action: "resync_all" }, attemptsMade: 3, opts: { attempts: 3 } } as any;
        await handleWorkerFailed(job, new Error("boom"));
        const count = await prisma.rawMaterialSheetSyncFailure.count({ where: { raw_material_id: { in: [RM_UUID, OTHER_UUID] } } });
        expect(count).toBe(0);
    });
});

describe("handleWorkerCompleted", () => {
    test("resolves failures for the completed raw_material_id only", async () => {
        await prisma.rawMaterialSheetSyncFailure.createMany({
            data: [
                { raw_material_id: RM_UUID,    action: "upsert", error_message: "e", attempt_count: 3, last_attempted_at: new Date() },
                { raw_material_id: OTHER_UUID, action: "upsert", error_message: "e", attempt_count: 3, last_attempted_at: new Date() },
            ],
        });

        const mockJob = { data: { action: "upsert", rawMaterialId: RM_UUID } } as any;
        await handleWorkerCompleted(mockJob);

        const resolved   = await prisma.rawMaterialSheetSyncFailure.findFirst({ where: { raw_material_id: RM_UUID } });
        const unresolved = await prisma.rawMaterialSheetSyncFailure.findFirst({ where: { raw_material_id: OTHER_UUID } });

        expect(resolved?.resolved_at).not.toBeNull();
        expect(unresolved?.resolved_at).toBeNull();
    });
});
