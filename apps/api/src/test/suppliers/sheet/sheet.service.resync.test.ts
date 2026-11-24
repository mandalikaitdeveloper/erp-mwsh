import { describe, test, expect, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { resyncOne, resyncFailed, processResyncAll, resyncAll, getResyncAllStatus } from "../../../modules/application/suppliers/sheet/sheet.service.js";
import * as sheetQueue from "../../../modules/application/suppliers/sheet/sheet.queue.js";
import { GoogleSheetsClient } from "../../../lib/google-sheets.js";
import * as sheetQueueModule from "../../../modules/application/suppliers/sheet/sheet.queue.js";

const writeRangeSpy = spyOn(GoogleSheetsClient.prototype, "writeRange").mockResolvedValue(undefined);
const clearRangeSpy = spyOn(GoogleSheetsClient.prototype, "clearRange").mockResolvedValue(undefined);
const enqueueSpy = spyOn(sheetQueue, "enqueueSupplierSheetSync");

async function cleanup() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SRS-" } } });
    await prisma.supplierSheetSyncFailure.deleteMany();
}

async function createSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: { code: "SRS-0001", name: "Resync Test", slug: "srs-resync-test", is_fragrance: false, ...over },
    });
}

/** The published data row of one slug. The resync writes every supplier, ordered by code. */
function rowOf(rows: string[][], slug: string): string[] | undefined {
    return rows.find((row) => row[0] === slug);
}

beforeEach(async () => {
    await cleanup();
    enqueueSpy.mockClear();
    enqueueSpy.mockImplementation(async () => {});
    (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = true;
});

afterEach(() => {
    (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
});

afterAll(async () => {
    await cleanup();
    enqueueSpy.mockRestore();
});

describe("resyncOne", () => {
    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
        await expect(resyncOne("any-slug")).rejects.toMatchObject({ statusCode: 503 });
    });

    test("404 slug tidak ada", async () => {
        await expect(resyncOne("ghost-slug")).rejects.toMatchObject({ statusCode: 404 });
    });

    test("404 supplier fragrance (guard polarity)", async () => {
        const s = await createSupplier({ is_fragrance: true });
        await expect(resyncOne(s.slug)).rejects.toMatchObject({ statusCode: 404 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("aktif → enqueue upsert", async () => {
        const s = await createSupplier();
        const result = await resyncOne(s.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(result).toEqual({ slug: s.slug, jobId: `upsert-${s.slug}`, state: "queued" });
    });

    test("trash → enqueue delete", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        const result = await resyncOne(s.slug);
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: s.id, slug: s.slug });
        expect(result.jobId).toBe(`delete-${s.slug}`);
    });
});

describe("resyncFailed", () => {
    async function addFailure(supplierId: number) {
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: supplierId, action: "upsert", error_message: "err",
                attempt_count: 3, last_attempted_at: new Date(),
            },
        });
    }

    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
        await expect(resyncFailed()).rejects.toMatchObject({ statusCode: 503 });
    });

    test("tanpa failure → {0, 0}", async () => {
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("supplier aktif → re-enqueue upsert", async () => {
        const s = await createSupplier();
        await addFailure(s.id);
        const result = await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "upsert", supplierId: s.id, slug: s.slug });
        expect(result).toEqual({ enqueued: 1, total: 1 });
    });

    test("supplier trash → re-enqueue delete", async () => {
        const s = await createSupplier({ deleted_at: new Date() });
        await addFailure(s.id);
        await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledWith({ action: "delete", supplierId: s.id, slug: s.slug });
    });

    test("orphan (supplier hilang dari DB) → auto-resolve, tidak enqueue", async () => {
        await addFailure(999999);
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 1 });
        expect(enqueueSpy).not.toHaveBeenCalled();
        const unresolved = await prisma.supplierSheetSyncFailure.count({ where: { resolved_at: null } });
        expect(unresolved).toBe(0);
    });

    test("failure milik fragrance → auto-resolve, tidak enqueue", async () => {
        const s = await createSupplier({ is_fragrance: true });
        await addFailure(s.id);
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 1 });
        expect(enqueueSpy).not.toHaveBeenCalled();
    });

    test("dua failure supplier sama → enqueue sekali (dedupe by id)", async () => {
        const s = await createSupplier();
        await addFailure(s.id);
        await addFailure(s.id);
        const result = await resyncFailed();
        expect(enqueueSpy).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ enqueued: 1, total: 2 });
    });

    test("failure ber-flag is_fragrance:true TIDAK disentuh (tidak enqueue, tidak resolve)", async () => {
        await prisma.supplierSheetSyncFailure.create({
            data: {
                supplier_id: 888888, is_fragrance: true, action: "upsert",
                error_message: "frag err", attempt_count: 3, last_attempted_at: new Date(),
            },
        });
        const result = await resyncFailed();
        expect(result).toEqual({ enqueued: 0, total: 0 });
        expect(enqueueSpy).not.toHaveBeenCalled();
        const untouched = await prisma.supplierSheetSyncFailure.count({
            where: { supplier_id: 888888, resolved_at: null },
        });
        expect(untouched).toBe(1);
    });
});

describe("processResyncAll", () => {
    let s: Awaited<ReturnType<typeof createSupplier>>;

    beforeEach(async () => {
        await cleanup();
        writeRangeSpy.mockClear();
        clearRangeSpy.mockClear();
        s = await createSupplier({ code: "SRS-RA-0001", name: "Resync All Test", slug: "srs-resync-all-test" });
    });

    test("writeRange A1:H1 (header) dipanggil pertama", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        expect(writeRangeSpy.mock.calls[0]![0]).toBe("A1:H1");
    });

    test("col A row data = supplier.slug", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        const [[, dataValues]] = writeRangeSpy.mock.calls.slice(1) as [[string, string[][]]];
        expect(rowOf(dataValues, s.slug)![0]).toBe(s.slug);
    });

    test("col A row data = supplier.slug, even when another supplier sorts first", async () => {
        // The resync publishes every supplier ordered by code. A supplier left by another test file
        // or by a crashed run can hold the first row, so this fixture reads its own row.
        await prisma.supplier.create({
            data: { code: "SRS-AAA-0000", name: "Earlier Code", slug: "srs-earlier-code" },
        });
        await processResyncAll({ updateProgress: async () => {} } as any);
        const [[, dataValues]] = writeRangeSpy.mock.calls.slice(1) as [[string, string[][]]];
        expect(rowOf(dataValues, s.slug)![0]).toBe(s.slug);
    });

    test("updateProgress last call percent=100", async () => {
        const progress: unknown[] = [];
        await processResyncAll({ updateProgress: async (p: unknown) => { progress.push(p); } } as any);
        expect((progress.at(-1) as { percent: number }).percent).toBe(100);
    });

    test("clearRange dipanggil A{total+2}:H", async () => {
        await processResyncAll({ updateProgress: async () => {} } as any);
        // Resync includes every eligible supplier, including shared fixtures.
        // Clear must begin immediately after the actual published data rows.
        const publishedRows = writeRangeSpy.mock.calls.slice(1).flatMap(([, rows]) => rows);
        expect(publishedRows.some((row) => row[0] === s.slug)).toBe(true);
        expect(clearRangeSpy).toHaveBeenCalledTimes(1);
        expect(clearRangeSpy.mock.calls[0]![0]).toBe(`A${publishedRows.length + 2}:H`);
    });

    test("resolve open failures is_fragrance:false", async () => {
        await prisma.supplierSheetSyncFailure.create({
            data: { supplier_id: s.id, is_fragrance: false, action: "upsert",
                    error_message: "x", attempt_count: 3, last_attempted_at: new Date() },
        });
        await processResyncAll({ updateProgress: async () => {} } as any);
        const f = await prisma.supplierSheetSyncFailure.findFirst({ where: { supplier_id: s.id } });
        expect(f!.resolved_at).not.toBeNull();
    });
});

describe("resyncAll service", () => {
    test("503 saat sync disabled", async () => {
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = false;
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 503 });
        (env as { SUPPLIER_SHEET_SYNC_ENABLED: boolean }).SUPPLIER_SHEET_SYNC_ENABLED = true;
    });

    test("409 saat already_running", async () => {
        const spy = spyOn(sheetQueueModule, "enqueueSupplierSheetResyncAll").mockResolvedValueOnce("already_running");
        await expect(resyncAll()).rejects.toMatchObject({ statusCode: 409 });
        spy.mockRestore();
    });

    test("happy path → { jobId, state: 'queued' }", async () => {
        const spy = spyOn(sheetQueueModule, "enqueueSupplierSheetResyncAll").mockResolvedValueOnce("queued");
        const result = await resyncAll();
        expect(result.state).toBe("queued");
        expect(result.jobId).toBe("supplier-sheet-resync-all");
        spy.mockRestore();
    });
});

describe("getResyncAllStatus service", () => {
    test("404 saat job tidak ada", async () => {
        await expect(getResyncAllStatus()).rejects.toMatchObject({ statusCode: 404 });
    });
});
