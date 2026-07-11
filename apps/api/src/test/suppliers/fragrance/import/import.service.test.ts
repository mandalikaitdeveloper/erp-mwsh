import { describe, expect, test, beforeEach, afterAll, spyOn } from "bun:test";
import {
    preview,
    getPreview,
    execute,
    getStatus,
    IMPORT_MAX_ROWS,
} from "../../../../modules/application/suppliers/fragrance/import/import.service.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../config/redis.js";
import { supplierFragranceImportQueue } from "../../../../modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.queue.js";
import * as csv from "../../../../lib/csv.js";

const IMPORT_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("Supplier Fragrance Import Service", () => {
    beforeEach(() => {
        spyOn(csv, "ParseCSV").mockRestore();
        spyOn(ImportCacheService, "save").mockRestore();
        spyOn(ImportCacheService, "get").mockRestore();
        spyOn(redisClient, "set").mockRestore();
        spyOn(redisClient, "del").mockRestore();
        spyOn(supplierFragranceImportQueue, "add").mockRestore();
        spyOn(supplierFragranceImportQueue, "getJob").mockRestore();
    });

    test("preview happy path: returns valid preview DTO", async () => {
        const mockRows = [
            ["SLUG", "NAME", "PHONE"],
            ["", "PT Fragrance A", "0822222222"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        const saveSpy = spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.total).toBe(1);
        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(saveSpy).toHaveBeenCalled();
    });

    test("preview throws BadRequestError for header-only file", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([["SLUG", "NAME"]]);
        await expect(preview(Buffer.from("dummy"), "owner@test.local")).rejects.toThrow(/hanya berisi header/i);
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
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({ valid: 2 } as any);
        spyOn(supplierFragranceImportQueue, "add").mockResolvedValueOnce({} as any);

        const res = await execute(IMPORT_ID, "update", "owner@test.local");
        expect(res.state).toBe("queued");
    });

    test("execute throws ConflictError when lock taken", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce(null);
        await expect(execute(IMPORT_ID, "update", "owner@test.local")).rejects.toThrow(/berjalan/i);
    });

    test("execute releases lock and throws when cache missing", async () => {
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
        spyOn(supplierFragranceImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        const res = await getStatus(IMPORT_ID, "owner@test.local");
        expect(res.state).toBe("completed");
        expect(res.progress).toBe(100);
    });

    test("getStatus throws NotFoundError when job missing", async () => {
        spyOn(supplierFragranceImportQueue, "getJob").mockResolvedValueOnce(undefined);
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
        spyOn(supplierFragranceImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        await expect(getStatus(IMPORT_ID, "attacker@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });
});

import prisma from "../../../../config/prisma.js";

function buildFragRows(headers: string[], ...data: string[][]): string[][] {
    return [headers, ...data];
}

async function createFragSupplier(over: Record<string, unknown> = {}) {
    return prisma.supplier.create({
        data: {
            code: "FIM-0001", name: "Frag Matrix Test", slug: "frag-matrix-test",
            is_fragrance: true, currency: "IDR", source: "LOCAL", ...over,
        },
    });
}

async function cleanupFragMatrix() {
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "FIM-" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Frag Matrix" } } });
    await prisma.supplier.deleteMany({ where: { name: { startsWith: "Frag Brand" } } });
}

describe("fragrance preview — SLUG matrix (DB integration)", () => {
    beforeEach(async () => {
        await cleanupFragMatrix();
        spyOn(csv, "ParseCSV").mockRestore();
        spyOn(ImportCacheService, "save").mockResolvedValue(undefined);
    });
    afterAll(cleanupFragMatrix);

    test("case 4: SLUG tidak dikenal → error instruksi hapus SLUG", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildFragRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            ["slug-frag-unknown-xyz", "PT Unknown Frag", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
    });

    test("case 3: SLUG valid di DB (fragrance) → clean", async () => {
        const s = await createFragSupplier({ slug: "frag-matrix-valid" });
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildFragRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            [s.slug, "Updated Frag", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.valid).toBe(1);
        expect(res.rows[0]!.warnings).toHaveLength(0);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("case 2: no SLUG, derived ada (fragrance) → warning 'akan di-update'", async () => {
        await createFragSupplier({ name: "Frag Matrix Derived", slug: "frag-matrix-derived" });
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildFragRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Frag Matrix Derived", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.rows[0]!.warnings[0]).toContain("akan di-update");
    });

    test("case 1: no SLUG, derived tidak ada → warning 'akan di-create'", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildFragRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Frag Brand New Unique", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.rows[0]!.warnings[0]).toContain("akan di-create");
    });

    test("non-fragrance supplier dengan slug sama → case 4 error (polarity guard)", async () => {
        await prisma.supplier.create({
            data: {
                code: "FIM-NONFRAG", name: "Nonfrag Guard", slug: "frag-matrix-nonfrag-guard",
                is_fragrance: false, currency: "IDR", source: "LOCAL",
            },
        });
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildFragRows(
            ["SLUG", "NAME", "CURRENCY", "SOURCE"],
            ["frag-matrix-nonfrag-guard", "Nonfrag Guard", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(res.rows[0]!.errors[0]).toContain("SLUG tidak dikenal");
        await prisma.supplier.deleteMany({ where: { code: "FIM-NONFRAG" } });
    });

    test("valid row punya field warnings array", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce(buildFragRows(
            ["NAME", "CURRENCY", "SOURCE"],
            ["Frag Z New Unique", "IDR", "LOCAL"],
        ));
        const res = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(Array.isArray(res.rows[0]!.warnings)).toBe(true);
    });
});

