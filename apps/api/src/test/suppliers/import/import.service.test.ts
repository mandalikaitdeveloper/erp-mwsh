import { describe, expect, test, beforeEach, afterAll, spyOn } from "bun:test";
import {
    preview,
    getPreview,
    execute,
    getStatus,
    IMPORT_MAX_ROWS,
} from "../../../modules/application/suppliers/import/import.service.js";
import { ImportCacheService } from "../../../lib/utils/import.cache.js";
import { redisClient } from "../../../config/redis.js";
import { supplierImportQueue } from "../../../modules/application/suppliers/import/queue/supplier-import.queue.js";
import * as csv from "../../../lib/csv.js";

const IMPORT_ID = "11111111-2222-3333-4444-555555555555";

describe("Supplier Import Service", () => {
    beforeEach(() => {
        spyOn(csv, "ParseCSV").mockRestore();
        spyOn(ImportCacheService, "save").mockRestore();
        spyOn(ImportCacheService, "get").mockRestore();
        spyOn(redisClient, "set").mockRestore();
        spyOn(redisClient, "del").mockRestore();
        spyOn(supplierImportQueue, "add").mockRestore();
        spyOn(supplierImportQueue, "getJob").mockRestore();
    });

    test("preview happy path: parses buffer, validates rows, caches result", async () => {
        const mockRows = [
            ["SLUG", "CODE", "NAME", "COUNTRY", "PHONE", "CURRENCY", "SOURCE", "ADDRESS"],
            ["", "SUP-ABCDE-0001", "PT ABC", "Indonesia", "0811111111", "IDR", "LOCAL", "Jl. Test 1"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        const saveSpy = spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.total).toBe(1);
        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(res.rows[0]!.name).toBe("PT ABC");
        expect(res.rows[0]!.slug).toBeNull();
        expect(saveSpy).toHaveBeenCalled();
    });

    test("preview handles invalid row: missing NAME", async () => {
        const mockRows = [
            ["SLUG", "CODE", "NAME", "COUNTRY"],
            ["supplier-xyz", "SUP-ABCDE-0001", "", "Indonesia"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.total).toBe(1);
        expect(res.valid).toBe(0);
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors.length).toBeGreaterThan(0);
    });

    test("preview throws BadRequestError when file is empty or header only", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([["SLUG", "NAME"]]);
        await expect(preview(Buffer.from("dummy"), "owner@test.local")).rejects.toThrow(/hanya berisi header/i);
    });

    test("preview throws BadRequestError when required header NAME is missing", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "CODE", "COUNTRY"],
            ["supplier-abc", "SUP-ABCDE-0001", "Indonesia"],
        ]);
        await expect(preview(Buffer.from("dummy"), "owner@test.local")).rejects.toThrow(/Header wajib 'NAME'/i);
    });

    test("preview throws PayloadTooLargeError when rows > IMPORT_MAX_ROWS", async () => {
        const header = ["SLUG", "NAME"];
        const dummyRows: string[][] = [header];
        for (let i = 0; i < IMPORT_MAX_ROWS + 1; i++) {
            dummyRows.push([`supplier-${i}`, `Supplier ${i}`]);
        }
        spyOn(csv, "ParseCSV").mockReturnValueOnce(dummyRows);
        await expect(preview(Buffer.from("dummy"), "owner@test.local")).rejects.toThrow(/Maksimal data import/i);
    });

    test("preview marks duplicate SLUG within file as error", async () => {
        const mockRows = [
            ["SLUG", "NAME"],
            ["dup-slug", "PT ABC"],
            ["dup-slug", "PT DEF"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        const dupRow = res.rows.find((r) => r.errors.some((e) => /duplikat/i.test(e)));
        expect(dupRow).toBeDefined();
    });

    test("preview marks duplicate PHONE within file (different slug) as error", async () => {
        const mockRows = [
            ["SLUG", "NAME", "PHONE"],
            ["slug-a", "PT ABC", "0811111111"],
            ["slug-b", "PT DEF", "0811111111"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        const dupRow = res.rows.find((r) => r.errors.some((e) => /telepon.*duplikat/i.test(e)));
        expect(dupRow).toBeDefined();
    });

    test("getPreview returns cached preview DTO", async () => {
        const mockCache = {
            import_id: IMPORT_ID, total: 1, valid: 1, invalid: 0,
            rows: [], createdAt: Date.now(),
        };
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(mockCache);

        const res = await getPreview(IMPORT_ID, "owner@test.local");
        expect(res).toEqual(mockCache);
    });

    test("getPreview throws NotFoundError when cache is missing", async () => {
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(getPreview(IMPORT_ID, "owner@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });

    test("execute acquires lock, checks cache, enqueues job", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({ valid: 3 } as any);
        spyOn(supplierImportQueue, "add").mockResolvedValueOnce({} as any);

        const res = await execute(IMPORT_ID, "update", "owner@test.local");

        expect(res.state).toBe("queued");
        expect(res.jobId).toBe(IMPORT_ID);
    });

    test("execute throws ConflictError when lock conflict", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce(null);
        await expect(execute(IMPORT_ID, "update", "owner@test.local")).rejects.toThrow(/berjalan/i);
    });

    test("execute throws BadRequestError and releases lock when cache missing", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update", "owner@test.local")).rejects.toThrow(/tidak valid/i);
        expect(delSpy).toHaveBeenCalled();
    });

    test("execute throws NotFoundError when actorEmail does not match the preview owner", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update", "attacker@example.com")).rejects.toThrow(/tidak valid/i);
        expect(delSpy).toHaveBeenCalled();
    });

    test("getStatus returns job DTO", async () => {
        const mockJob = {
            data: { actorEmail: "owner@test.local" },
            getState: () => Promise.resolve("completed"),
            progress: 100,
            returnvalue: { import_id: IMPORT_ID, total: 5, created: 5, updated: 0, skipped: 0, restored: 0, warnings: [] },
            failedReason: undefined,
            attemptsMade: 1,
        } as any;
        spyOn(supplierImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        const res = await getStatus(IMPORT_ID, "owner@test.local");
        expect(res.state).toBe("completed");
        expect(res.progress).toBe(100);
    });

    test("getStatus throws NotFoundError when job missing", async () => {
        spyOn(supplierImportQueue, "getJob").mockResolvedValueOnce(undefined);
        await expect(getStatus(IMPORT_ID, "owner@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });

    test("getStatus throws NotFoundError when requesterEmail does not match job.data.actorEmail", async () => {
        const mockJob = {
            data: { import_id: IMPORT_ID, mode: "update", actorEmail: "owner@test.local" },
            getState: () => Promise.resolve("completed"),
            progress: 100,
            returnvalue: undefined,
            failedReason: undefined,
            attemptsMade: 1,
        } as any;
        spyOn(supplierImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        await expect(getStatus(IMPORT_ID, "attacker@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });
});

import prisma from "../../../config/prisma.js";

function buildRows(headers: string[], ...data: string[][]): string[][] {
    return [headers, ...data];
}

async function createTestSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "SIM-0001", name: "Matrix Test", slug: "matrix-test",
            is_fragrance: false, currency: "IDR", source: "LOCAL", ...over,
        },
    });
}

async function cleanupMatrix() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "SIM-" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Matrix" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Supplier Brand" } } });
}

describe("preview — SLUG matrix (DB integration)", () => {
    beforeEach(async () => {
        await cleanupMatrix();
        spyOn(csv, "ParseCSV").mockRestore();
        spyOn(ImportCacheService, "save").mockResolvedValue(undefined);
    });
    afterAll(cleanupMatrix);

    test("case 4: SLUG tidak dikenal → error instruksi hapus SLUG", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            ["slug-definitely-unknown-xyz", "PT Unknown", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
    });

    test("case 3: SLUG valid di DB → clean (no warnings, no errors)", async () => {
        const s = await createTestSupplier({ slug: "matrix-valid-slug" });
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            [s.slug, "Updated Name", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings).toHaveLength(0);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 2: no SLUG, derived ada di DB → warning 'akan di-update'", async () => {
        await createTestSupplier({ name: "Supplier Lama Derived", slug: "supplier-lama-derived" });
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Supplier Lama Derived", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.rows[0]!.warnings[0]).toContain("akan di-update");
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 1: no SLUG, derived tidak ada → warning 'akan di-create'", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Supplier Brand New Unique", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.rows[0]!.warnings[0]).toContain("akan di-create");
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("supplier di trash (case 3) → warning di trash", async () => {
        const s = await createTestSupplier({ slug: "matrix-trashed", deleted_at: new Date() });
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            [s.slug, "Trashed", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.rows[0]!.warnings.some(w => w.includes("di trash"))).toBe(true);
    });

    test("code conflict untuk new row → error CODE", async () => {
        await createTestSupplier({ code: "SIM-CODE-TAKEN", slug: "matrix-code-taken" });
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildRows(
            ["NAME", "CODE", "CURRENCY", "SOURCE"],
            ["Supplier Different Name", "SIM-CODE-TAKEN", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.rows[0]!.errors[0]).toContain("CODE sudah digunakan");
    });

    test("valid row punya field warnings array", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Supplier Z New", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(Array.isArray(res.rows[0]!.warnings)).toBe(true);
    });
});
