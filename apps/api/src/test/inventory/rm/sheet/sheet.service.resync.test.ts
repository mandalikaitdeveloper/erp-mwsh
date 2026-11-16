import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { resyncOne, resyncFailed, processResyncAll, resyncAll } from "../../../../modules/application/inventory/rm/sheet/sheet.service.js";
import * as sheetQueue from "../../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { deleteItemLeftovers, deleteItems, itemActor } from "../../fg/fg-item.fixture.js";

const enqueueSpy = spyOn(sheetQueue, "enqueueRMSheetSync");
const enqueueResyncAllSpy = spyOn(sheetQueue, "enqueueRMSheetResyncAll");
const writeRangeSpy = spyOn(GoogleSheetsClient.prototype, "writeRange" as any);
const clearRangeSpy = spyOn(GoogleSheetsClient.prototype, "clearRange" as any);

async function cleanupRS() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { name: { startsWith: "RS-" } } } });
    await deleteItems({ sku: { startsWith: "RS-RM-" } });
    await deleteItemLeftovers("RS-RM-");
    await prisma.rawMaterialSheetSyncFailure.deleteMany();
}

beforeEach(async () => {
    await cleanupRS();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
    enqueueResyncAllSpy.mockClear();
    enqueueResyncAllSpy.mockImplementation(async () => "queued");
    writeRangeSpy.mockClear();
    writeRangeSpy.mockImplementation(async () => {});
    clearRangeSpy.mockClear();
    clearRangeSpy.mockImplementation(async () => {});
    (env as any).RM_SHEET_SYNC_ENABLED = true;
});

afterEach(async () => {
    await cleanupRS();
    (env as any).RM_SHEET_SYNC_ENABLED = false;
});

async function createTestRM(softDeleted = false) {
    const { create, softDelete } = await import("../../../../modules/application/inventory/rm/rm.service.js");
    const rm = await create({ sku: "RS-RM-001", name: "RS-RM-001", unit: "KG" }, itemActor("test@test.local"));
    if (softDeleted) await softDelete(rm.slug, itemActor("test@test.local"));
    return prisma.item.findFirst({ where: { sku: "RS-RM-001" } });
}

describe("resyncOne", () => {
    test("throws 503 when sync disabled", async () => {
        (env as any).RM_SHEET_SYNC_ENABLED = false;
        await expect(resyncOne("non-existent-slug"))
            .rejects.toMatchObject({ statusCode: 503 });
    });

    test("throws 404 when RM not found", async () => {
        await expect(resyncOne("non-existent-slug"))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("enqueues upsert for active RM", async () => {
        const rm = await createTestRM();
        const result = await resyncOne(rm!.slug);
        expect(result.state).toBe("queued");
        expect(result.rawMaterialId).toBe(rm!.id);
        expect(result.jobId).toBe(`upsert-${rm!.id}`);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", rawMaterialId: rm!.id });
    });

    test("enqueues delete for soft-deleted RM", async () => {
        const rm = await createTestRM(true);
        await resyncOne(rm!.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", rawMaterialId: rm!.id, slug: rm!.slug });
    });
});

describe("resyncFailed", () => {
    test("throws 503 when sync disabled", async () => {
        (env as any).RM_SHEET_SYNC_ENABLED = false;
        await expect(resyncFailed())
            .rejects.toMatchObject({ statusCode: 503 });
    });

    test("returns {0, 0} when no failures", async () => {
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
    });

    test("auto-resolves orphan failures (RM deleted from DB)", async () => {
        await prisma.rawMaterialSheetSyncFailure.create({
            data: {
                raw_material_id: "00000000-dead-beef-cafe-000000000001", action: "upsert",
                error_message: "orphan", attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        const result = await resyncFailed();
        expect(result.total).toBe(1);
        expect(result.enqueued).toBe(0);
        const failure = await prisma.rawMaterialSheetSyncFailure.findFirst({
            where: { raw_material_id: "00000000-dead-beef-cafe-000000000001" },
        });
        expect(failure?.resolved_at).not.toBeNull();
    });

    test("enqueues jobs for real failures (RM still in DB)", async () => {
        const rm = await createTestRM();
        await prisma.rawMaterialSheetSyncFailure.create({
            data: {
                raw_material_id: rm!.id, action: "upsert",
                error_message: "Google API error", attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        const result = await resyncFailed();
        expect(result.total).toBe(1);
        expect(result.enqueued).toBe(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", rawMaterialId: rm!.id });
    });

    test("already-resolved failures are not re-enqueued", async () => {
        await prisma.rawMaterialSheetSyncFailure.create({
            data: {
                raw_material_id: "00000000-0000-0000-0000-000000000002", action: "upsert",
                error_message: "old", attempt_count: 3, last_attempted_at: new Date(),
                resolved_at: new Date(),
            },
        });
        const result = await resyncFailed();
        expect(result.total).toBe(0);
        expect(enqueueSpy).not.toHaveBeenCalled();
    });
});

describe("processResyncAll", () => {
    test("writes header + data chunks + clears leftover + resolves failures", async () => {
        const rm = await createTestRM();
        await prisma.rawMaterialSheetSyncFailure.create({
            data: {
                raw_material_id: rm!.id, action: "upsert",
                error_message: "x", attempt_count: 3, last_attempted_at: new Date(),
            },
        });

        const progressCalls: unknown[] = [];
        const fakeJob = { updateProgress: async (p: unknown) => { progressCalls.push(p); } } as any;

        const result = await processResyncAll(fakeJob);

        expect(writeRangeSpy.mock.calls[0]![0]).toBe("A1:M1");
        const [dataRange, dataValues] = writeRangeSpy.mock.calls[1] as [string, string[][]];
        expect(dataRange).toBe(`A2:M${1 + result.total}`);
        expect(dataValues.some((row) => row[0] === rm!.slug)).toBe(true);
        expect(clearRangeSpy).toHaveBeenCalledWith(`A${result.total + 2}:M`);
        expect(progressCalls.at(-1)).toMatchObject({ percent: 100 });
        const failure = await prisma.rawMaterialSheetSyncFailure.findFirst({ where: { raw_material_id: rm!.id } });
        expect(failure!.resolved_at).not.toBeNull();
    });
});

describe("resyncAll", () => {
    test("throws 503 when enqueueRMSheetResyncAll returns disabled", async () => {
        enqueueResyncAllSpy.mockImplementationOnce(async () => "disabled");
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 503 });
    });

    test("throws 409 when enqueueRMSheetResyncAll returns already_running", async () => {
        enqueueResyncAllSpy.mockImplementationOnce(async () => "already_running");
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 409 });
    });

    test("returns queued response when enqueueRMSheetResyncAll returns queued", async () => {
        enqueueResyncAllSpy.mockImplementationOnce(async () => "queued");
        const res = await resyncAll();
        expect(res).toEqual({ jobId: "rm-sheet-resync-all", state: "queued" });
    });
});
