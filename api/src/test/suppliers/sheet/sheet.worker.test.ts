import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import type { Job } from "bullmq";
import prisma from "../../../config/prisma.js";
import {
    handleWorkerFailed,
    handleWorkerCompleted,
} from "../../../modules/application/suppliers/sheet/sheet.worker.js";
import type { SupplierSheetSyncJobDTO } from "../../../modules/application/suppliers/sheet/sheet.schema.js";

function fakeJob(over: Partial<{ attemptsMade: number; attempts: number }> = {}): Job<SupplierSheetSyncJobDTO> {
    return {
        data:         { action: "upsert", supplierId: 424242, slug: "wrk-test-supplier" },
        attemptsMade: over.attemptsMade ?? 3,
        opts:         { attempts: over.attempts ?? 3 },
    } as Job<SupplierSheetSyncJobDTO>;
}

async function cleanup() {
    await prisma.supplierSheetSyncFailure.deleteMany({ where: { supplier_id: 424242 } });
}

beforeEach(cleanup);
afterAll(cleanup);

describe("handleWorkerFailed", () => {
    test("job undefined → no-op", async () => {
        await handleWorkerFailed(undefined, new Error("x"));
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242 } })).toBe(0);
    });

    test("attempt belum exhausted → tidak record", async () => {
        await handleWorkerFailed(fakeJob({ attemptsMade: 1 }), new Error("transient"));
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242 } })).toBe(0);
    });

    test("attempt exhausted → record failure", async () => {
        await handleWorkerFailed(fakeJob(), new Error("terminal error"));
        const rec = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: 424242 } });
        expect(rec).not.toBeNull();
        expect(rec!.action).toBe("upsert");
        expect(rec!.error_message).toBe("terminal error");
        expect(rec!.attempt_count).toBe(3);
        expect(rec!.resolved_at).toBeNull();
    });

    test("error message truncate 4000", async () => {
        await handleWorkerFailed(fakeJob(), new Error("x".repeat(5000)));
        const rec = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: 424242 } });
        expect(rec!.error_message.length).toBe(4000);
    });

    test("handleWorkerFailed: resync_all job → no failure record (guard)", async () => {
        const job = {
            data:         { action: "resync_all" },
            attemptsMade: 3,
            opts:         { attempts: 3 },
        } as any;
        await handleWorkerFailed(job, new Error("bulk error"));
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242 } })).toBe(0);
    });
});

describe("handleWorkerCompleted", () => {
    test("resolve semua unresolved supplier target saja", async () => {
        await prisma.supplierSheetSyncFailure.createMany({
            data: [
                { supplier_id: 424242, action: "upsert", error_message: "a", attempt_count: 3, last_attempted_at: new Date() },
                { supplier_id: 424242, action: "delete", error_message: "b", attempt_count: 3, last_attempted_at: new Date() },
                { supplier_id: 555555, action: "upsert", error_message: "c", attempt_count: 3, last_attempted_at: new Date() },
            ],
        });
        await handleWorkerCompleted(fakeJob());
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 424242, resolved_at: null } })).toBe(0);
        expect(await prisma.supplierSheetSyncFailure.count({ where: { supplier_id: 555555, resolved_at: null } })).toBe(1);
        await prisma.supplierSheetSyncFailure.deleteMany({ where: { supplier_id: 555555 } });
    });
});
