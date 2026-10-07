import { describe, expect, test, beforeEach, afterEach, spyOn } from "bun:test";
import { preview, getPreview, execute, getStatus } from "../../../../modules/application/inventory/fg/import/import.service.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../config/redis.js";
import { fgImportQueue, enqueueFGImport } from "../../../../modules/application/inventory/fg/import/queue/import.queue.js";
import prisma from "../../../../config/prisma.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";

import * as csv from "../../../../lib/csv.js";

const IMPORT_ID = "33333333-4444-5555-6666-777777777777";
const IMP_CODE_PREFIX = "IMP-MATRIX-";

/** Helper: build mock CSV rows (header + data rows) */
function buildCsv(rows: string[][]): string[][] {
    return rows;
}

/** Helper: create a real FG in test DB for matrix tests */
async function createTestFG(opts: { code: string; deleted_at?: Date | null }) {
    return prisma.finishGood.create({
        data: {
            code: opts.code,
            name: `Test FG ${opts.code}`,
            slug: normalizeSlug(`Test FG ${opts.code}`),
            gender: "UNISEX",
            ...(opts.deleted_at !== undefined ? { deleted_at: opts.deleted_at } : {}),
        },
    });
}

/** Cleanup all matrix-test FGs */
async function cleanupMatrixFGs() {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: IMP_CODE_PREFIX } } });
}

describe("FG Import Service (Task 5)", () => {
    beforeEach(() => {
        spyOn(csv, "ParseCSV").mockRestore();
        spyOn(ImportCacheService, "save").mockRestore();
        spyOn(ImportCacheService, "get").mockRestore();
        spyOn(redisClient, "set").mockRestore();
        spyOn(redisClient, "del").mockRestore();
        spyOn(fgImportQueue, "add").mockRestore();
        spyOn(fgImportQueue, "getJob").mockRestore();
    });

    test("preview parses buffer, caches result, and returns preview DTO", async () => {
        const mockRows = [
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE", "DISTRIBUTION", "SAFETY"],
            ["", "CODE-1", "FG 1", "UNISEX", "40", "125", "150"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.total).toBe(1);
        expect(res.valid).toBe(1);
        expect(res.rows[0]!.code).toBe("CODE-1");
        expect(res.rows[0]!.slug).toBeNull();
        expect(res.rows[0]!.distribution_percentage).toBe(125);
        expect(res.rows[0]!.safety_percentage).toBe(150);
    });

    test("preview defaults missing EDAR and SAFETY columns to zero", async () => {
        const mockRows = [
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            ["", "CODE-DEFAULT", "FG Default", "UNISEX", "40"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.rows[0]!.distribution_percentage).toBe(0);
        expect(res.rows[0]!.safety_percentage).toBe(0);
    });

    test("getPreview throws NotFoundError when cache is missing", async () => {
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(getPreview(IMPORT_ID, "owner@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });

    test("execute acquires lock, checks cache, and enqueues job", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            valid: 5,
        });
        spyOn(fgImportQueue, "add").mockResolvedValueOnce({} as any);

        const res = await execute(IMPORT_ID, "update", "owner@test.local");

        expect(res.state).toBe("queued");
        expect(res.jobId).toBe(IMPORT_ID);
    });

    test("execute throws ConflictError when Redis lock cannot be acquired", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce(null);
        await expect(execute(IMPORT_ID, "update", "owner@test.local")).rejects.toThrow(/berjalan/i);
    });

    test("execute throws BadRequestError when cache is missing or valid <= 0", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update", "owner@test.local")).rejects.toThrow(/tidak valid/i);
    });

    test("execute throws NotFoundError when actorEmail does not match the preview owner", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update", "attacker@example.com")).rejects.toThrow(/tidak valid/i);
        expect(delSpy).toHaveBeenCalled();
    });

    test("getStatus returns job status DTO when job found", async () => {
        const mockRes = {
            import_id: IMPORT_ID,
            total: 10,
            created: 10,
            updated: 0,
            skipped: 0,
            restored: 0,
            warnings: [],
        };
        const mockJob = {
            data: { actorEmail: "owner@test.local" },
            getState: () => Promise.resolve("completed"),
            progress: 100,
            returnvalue: mockRes,
            failedReason: undefined,
            attemptsMade: 1,
        } as any;
        spyOn(fgImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        const res = await getStatus(IMPORT_ID, "owner@test.local");

        expect(res.state).toBe("completed");
        expect(res.progress).toBe(100);
        expect(res.result).toEqual(mockRes);
    });

    test("getStatus throws NotFoundError when job is missing", async () => {
        spyOn(fgImportQueue, "getJob").mockResolvedValueOnce(undefined);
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
        spyOn(fgImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        await expect(getStatus(IMPORT_ID, "attacker@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });
});

describe("preview — slug matching matrix", () => {
    beforeEach(async () => {
        spyOn(csv, "ParseCSV").mockRestore();
        spyOn(ImportCacheService, "save").mockRestore();
        await cleanupMatrixFGs();
    });
    afterEach(async () => {
        await cleanupMatrixFGs();
    });

    test("case 6: slug tidak dikenal → row error dengan instruksi hapus SLUG", async () => {
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            ["slug-tidak-ada", `${IMP_CODE_PREFIX}X1`, "Produk X", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
    });

    test("case 4: slug valid + code berubah → error karena CODE immutable", async () => {
        const fg = await createTestFG({ code: `${IMP_CODE_PREFIX}OLD` });
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            [fg.slug, `${IMP_CODE_PREFIX}NEW`, "Produk", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toContain("CODE tidak boleh diubah");
    });

    test("case 5: slug valid + code dipakai FG lain → error", async () => {
        const fgA = await createTestFG({ code: `${IMP_CODE_PREFIX}A` });
        await createTestFG({ code: `${IMP_CODE_PREFIX}B` });
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            [fgA.slug, `${IMP_CODE_PREFIX}B`, "Produk", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toBe("CODE sudah dipakai produk lain");
    });

    test("case 1-2: tanpa slug → behavior lama by CODE", async () => {
        await createTestFG({ code: `${IMP_CODE_PREFIX}EXIST` });
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            ["", `${IMP_CODE_PREFIX}EXIST`, "Produk", "UNISEX", "50"],
            ["", `${IMP_CODE_PREFIX}BARU`, "Produk", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(2);
        expect(res.rows[0]!.warnings[0]).toContain("akan di-update");
        expect(res.rows[1]!.warnings[0]).toContain("akan di-create");
    });

    test("case 3: slug valid + code match → tanpa warning", async () => {
        const fg = await createTestFG({ code: `${IMP_CODE_PREFIX}MATCH` });
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            [fg.slug, `${IMP_CODE_PREFIX}MATCH`, "Produk", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings).toHaveLength(0);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("trashed FG matched by slug → warning restore", async () => {
        const fg = await createTestFG({ code: `${IMP_CODE_PREFIX}TRASH`, deleted_at: new Date() });
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            [fg.slug, `${IMP_CODE_PREFIX}TRASH`, "Produk", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings.some((w) => w.includes("di trash"))).toBe(true);
    });

    test("duplikasi CODE intra-file (slug-rename vs code row) → kedua baris error", async () => {
        const fg = await createTestFG({ code: `${IMP_CODE_PREFIX}DUP-OLD` });
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            [fg.slug, `${IMP_CODE_PREFIX}DUP-NEW`, "Produk A", "UNISEX", "50"],
            ["", `${IMP_CODE_PREFIX}DUP-NEW`, "Produk B", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.invalid).toBe(2);
        expect(res.rows[0]!.errors.some((e) => e.includes("CODE duplikat di file"))).toBe(true);
        expect(res.rows[1]!.errors.some((e) => e.includes("CODE duplikat di file"))).toBe(true);
    });

    test("duplikasi CODE plain (tanpa slug, key sama) → bukan error, dedupe keep-last", async () => {
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            ["", `${IMP_CODE_PREFIX}DUP-SAME`, "Produk v1", "UNISEX", "50"],
            ["", `${IMP_CODE_PREFIX}DUP-SAME`, "Produk v2", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(2);
        expect(res.rows.every((r) => r.errors.length === 0)).toBe(true);
    });

    test("trashed FG matched by code (no slug) → warning update + restore", async () => {
        await createTestFG({ code: `${IMP_CODE_PREFIX}TRASH2`, deleted_at: new Date() });
        const mockRows = buildCsv([
            ["SLUG", "CODE", "NAME", "GENDER", "SIZE"],
            ["", `${IMP_CODE_PREFIX}TRASH2`, "Produk", "UNISEX", "50"],
        ]);
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce();

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings.some((w) => w.includes("akan di-update"))).toBe(true);
        expect(res.rows[0]!.warnings.some((w) => w.includes("di trash"))).toBe(true);
    });
});
