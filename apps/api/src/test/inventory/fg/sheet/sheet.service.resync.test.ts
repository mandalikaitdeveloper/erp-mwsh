import { describe, test, expect, beforeEach, afterEach, spyOn } from "bun:test";
import { prisma } from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { GoogleSheetsClient } from "../../../../lib/google-sheets.js";
import { resyncOne, resyncFailed, processResyncAll, resyncAll } from "../../../../modules/application/inventory/fg/sheet/sheet.service.js";
import * as sheetQueue from "../../../../modules/application/inventory/fg/sheet/sheet.queue.js";
import * as fgSheetQueue from "../../../../queues/fg-sheet.queue.js";

const enqueueSpy = spyOn(fgSheetQueue, "enqueueFGSheetSync");
const enqueueResyncAllSpy = spyOn(sheetQueue, "enqueueFGSheetResyncAll");
const writeRangeSpy = spyOn(GoogleSheetsClient.prototype, "writeRange" as any);
const clearRangeSpy = spyOn(GoogleSheetsClient.prototype, "clearRange" as any);

const BASE_FG = {
    code:     "RS-FG-001",
    name:     "Resync Test FG",
    size:     77702,
    category: "RS-Category",
    unit:     "PCS",
};

async function cleanupRS() {
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "RS-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "RS-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { name: { startsWith: "RS-" } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: [77702] } } });
    await prisma.fGSheetSyncFailure.deleteMany();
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
    (env as any).FG_SHEET_SYNC_ENABLED = true;
});

afterEach(async () => {
    await cleanupRS();
    (env as any).FG_SHEET_SYNC_ENABLED = false;
});

async function createTestFG(softDeleted = false) {
    const { create, softDelete } = await import("../../../../modules/application/inventory/fg/fg.service.js");
    const fg = await create({ ...BASE_FG } as any, "test@test.local");
    if (softDeleted) await softDelete(fg.slug, "test@test.local");
    return prisma.finishGood.findFirst({ where: { code: "RS-FG-001" } });
}

describe("resyncOne", () => {
    test("throws 503 when sync disabled", async () => {
        (env as any).FG_SHEET_SYNC_ENABLED = false;
        await expect(resyncOne("non-existent-slug"))
            .rejects.toMatchObject({ statusCode: 503 });
    });

    test("throws 404 when FG not found", async () => {
        await expect(resyncOne("non-existent-slug"))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("enqueues upsert for active FG", async () => {
        const fg = await createTestFG();
        const result = await resyncOne(fg!.slug);
        expect(result.state).toBe("queued");
        expect(result.fgId).toBe(fg!.id);
        expect(result.jobId).toBe(`upsert-${fg!.id}`);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: fg!.id });
    });

    test("enqueues delete for soft-deleted FG", async () => {
        const fg = await createTestFG(true);
        await resyncOne(fg!.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", fgId: fg!.id });
    });
});

describe("resyncFailed", () => {
    test("throws 503 when sync disabled", async () => {
        (env as any).FG_SHEET_SYNC_ENABLED = false;
        await expect(resyncFailed())
            .rejects.toMatchObject({ statusCode: 503 });
    });

    test("returns {0, 0} when no failures", async () => {
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
    });

    test("auto-resolves orphan failures (FG deleted from DB)", async () => {
        await prisma.fGSheetSyncFailure.create({
            data: {
                fg_id: "00000000-dead-beef-cafe-000000000001", action: "upsert",
                error_message: "orphan", attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        const result = await resyncFailed();
        expect(result.total).toBe(1);
        expect(result.enqueued).toBe(0);
        const failure = await prisma.fGSheetSyncFailure.findFirst({
            where: { fg_id: "00000000-dead-beef-cafe-000000000001" },
        });
        expect(failure?.resolved_at).not.toBeNull();
    });

    test("enqueues jobs for real failures (FG still in DB)", async () => {
        const fg = await createTestFG();
        await prisma.fGSheetSyncFailure.create({
            data: {
                fg_id: fg!.id, action: "upsert",
                error_message: "Google API error", attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        const result = await resyncFailed();
        expect(result.total).toBe(1);
        expect(result.enqueued).toBe(1);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", fgId: fg!.id });
    });

    test("already-resolved failures are not re-enqueued", async () => {
        await prisma.fGSheetSyncFailure.create({
            data: {
                fg_id: "00000000-0000-0000-0000-000000000002", action: "upsert",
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
        const fg = await createTestFG();
        await prisma.fGSheetSyncFailure.create({
            data: {
                fg_id: fg!.id, action: "upsert",
                error_message: "x", attempt_count: 3, last_attempted_at: new Date(),
            },
        });

        const progressCalls: unknown[] = [];
        const fakeJob = { updateProgress: async (p: unknown) => { progressCalls.push(p); } } as any;

        const result = await processResyncAll(fakeJob);

        expect(writeRangeSpy.mock.calls[0]![0]).toBe("A1:J1");
        const [dataRange, dataValues] = writeRangeSpy.mock.calls[1] as [string, string[][]];
        expect(dataRange).toBe(`A2:J${1 + result.total}`);
        expect(dataValues.some((row) => row[0] === fg!.slug)).toBe(true);
        expect(clearRangeSpy).toHaveBeenCalledWith(`A${result.total + 2}:J`);
        expect(progressCalls.at(-1)).toMatchObject({ percent: 100 });
        const failure = await prisma.fGSheetSyncFailure.findFirst({ where: { fg_id: fg!.id } });
        expect(failure!.resolved_at).not.toBeNull();
    });
});

describe("resyncAll", () => {
    test("throws 503 when enqueueFGSheetResyncAll returns disabled", async () => {
        enqueueResyncAllSpy.mockImplementationOnce(async () => "disabled");
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 503 });
    });

    test("throws 409 when enqueueFGSheetResyncAll returns already_running", async () => {
        enqueueResyncAllSpy.mockImplementationOnce(async () => "already_running");
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 409 });
    });

    test("returns queued response when enqueueFGSheetResyncAll returns queued", async () => {
        enqueueResyncAllSpy.mockImplementationOnce(async () => "queued");
        const res = await resyncAll();
        expect(res).toEqual({ jobId: "fg-sheet-resync-all", state: "queued" });
    });
});

