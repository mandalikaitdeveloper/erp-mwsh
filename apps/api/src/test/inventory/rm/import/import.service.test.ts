import { describe, expect, test, beforeEach, afterEach, spyOn } from "bun:test";
import { preview, getPreview, execute, getStatus, IMPORT_MAX_ROWS } from "../../../../modules/application/inventory/rm/import/import.service.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../config/redis.js";
import { rmImportQueue } from "../../../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
import * as csv from "../../../../lib/csv.js";
import prisma from "../../../../config/prisma.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../fg/fg-item.fixture.js";

const IMPORT_ID = "11111111-2222-3333-4444-555555555555";

describe("RM Import Service (Task 4)", () => {
    beforeEach(() => {
        spyOn(csv, "ParseCSV").mockRestore();
        spyOn(ImportCacheService, "save").mockRestore();
        spyOn(ImportCacheService, "get").mockRestore();
        spyOn(redisClient, "set").mockRestore();
        spyOn(redisClient, "del").mockRestore();
        spyOn(rmImportQueue, "add").mockRestore();
        spyOn(rmImportQueue, "getJob").mockRestore();
    });

    test("preview happy path: parses buffer, validates rows, caches result", async () => {
        const mockRows = [
            ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "MOQ", "MIN STOCK", "LEAD TIME", "SUPPLIER", "PRICE"],
            ["RM-001", "Kain Katun", "Kain", "Meter", "10", "50", "7", "", "25000"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        const saveSpy = spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.total).toBe(1);
        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(res.rows[0]!.sku).toBe("RM-001");
        expect(res.rows[0]!.supplier).toBeNull();
        expect(res.rows[0]!.slug).toBeNull();
        expect(res.rows[0]!.warnings).toBeDefined();
        expect(res.rows[0]!.is_others).toBeUndefined();
        expect(saveSpy).toHaveBeenCalled();
    });

    test.each(["", "   "])("preview treats blank SLUG %j as missing", async (slug) => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
            [slug, "RM-BLANK-SLUG-A", "Blank Slug A", "Kain", "Meter"],
            [slug, "RM-BLANK-SLUG-B", "Blank Slug B", "Kain", "Meter"],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);
        const result = await preview(Buffer.from("dummy"), "owner@test.local");
        expect(result.valid).toBe(2);
        expect(result.rows.map((row) => row.slug)).toEqual([null, null]);
    });

    test("preview parses trimmed case-insensitive OTHERS values", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "OTHERS"],
            ["RM-CF-TRUE", "Forecast True", "Kain", "Meter", " true "],
            ["RM-CF-FALSE", "Forecast False", "Kain", "Meter", "FaLsE"],
            ["RM-CF-BLANK", "Forecast Blank", "Kain", "Meter", ""],
        ]);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.rows.map((row) => row.is_others)).toEqual([true, false, undefined]);
    });

    test("preview handles invalid rows and identifies error messages", async () => {
        const mockRows = [
            ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "MOQ", "MIN STOCK", "LEAD TIME", "SUPPLIER", "PRICE"],
            ["", "", "Kain", "Meter", "10", "50", "7", "", "25000"], // missing barcode and name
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
        spyOn(csv, "ParseCSV").mockReturnValueOnce([["BARCODE", "MATERIAL NAME"]]);
        await expect(preview(Buffer.from("dummy"), "owner@test.local")).rejects.toThrow(/hanya berisi header/i);
    });

    test("preview throws BadRequestError when required header is missing", async () => {
        spyOn(csv, "ParseCSV").mockReturnValueOnce([
            ["MATERIAL NAME", "CATEGORY", "UOM", "CURRENCY"],
            ["Kain", "Kain", "Meter", "IDR"],
        ]);
        await expect(preview(Buffer.from("dummy"), "owner@test.local")).rejects.toThrow(/Header wajib 'SKU' tidak ditemukan/i);
    });

    test("preview throws PayloadTooLargeError (413) when upload > IMPORT_MAX_ROWS", async () => {
        const header = ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "CURRENCY"];
        const dummyRows: string[][] = [header];
        for (let i = 0; i < IMPORT_MAX_ROWS + 1; i++) {
            dummyRows.push([`RM-${i}`, "Kain", "Cat", "M", "IDR"]);
        }
        spyOn(csv, "ParseCSV").mockReturnValueOnce(dummyRows);
        await expect(preview(Buffer.from("dummy"), "owner@test.local")).rejects.toThrow(/Maksimal data import/i);
    });

    test("getPreview returns cached preview DTO", async () => {
        const mockCache = { import_id: IMPORT_ID, total: 1, valid: 1, invalid: 0, rows: [], createdAt: Date.now() };
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(mockCache);

        const res = await getPreview(IMPORT_ID, "owner@test.local");
        expect(res).toEqual(mockCache);
    });

    test("getPreview throws NotFoundError (404) when cache is missing", async () => {
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(getPreview(IMPORT_ID, "owner@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });

    test("execute acquires lock, checks cache, and enqueues job", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({ valid: 5 } as any);
        spyOn(rmImportQueue, "add").mockResolvedValueOnce({} as any);

        const res = await execute(IMPORT_ID, "update", "test@example.com");

        expect(res.state).toBe("queued");
        expect(res.jobId).toBe(IMPORT_ID);
    });

    test("execute throws ConflictError (409) when lock conflict occurs", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce(null);
        await expect(execute(IMPORT_ID, "update", "test@example.com")).rejects.toThrow(/berjalan/i);
    });

    test("execute throws BadRequestError (400) when cache missing or valid <= 0", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update", "test@example.com")).rejects.toThrow(/tidak valid/i);
        expect(delSpy).toHaveBeenCalled();
    });

    test("execute throws NotFoundError when actorEmail does not match the preview owner", async () => {
        spyOn(redisClient, "set").mockResolvedValueOnce("OK");
        // ImportCacheService.get is owner-aware — a mismatched actorEmail resolves to null, same as missing cache
        spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        const delSpy = spyOn(redisClient, "del").mockResolvedValueOnce(1);

        await expect(execute(IMPORT_ID, "update", "attacker@example.com")).rejects.toThrow(/tidak valid/i);
        expect(delSpy).toHaveBeenCalled();
    });

    test("getStatus returns job status DTO", async () => {
        const mockRes = { import_id: IMPORT_ID, total: 10, created: 10, updated: 0, skipped: 0, restored: 0, warnings: [] };
        const mockJob = {
            data: { actorEmail: "owner@test.local" },
            getState: () => Promise.resolve("completed"),
            progress: 100,
            returnvalue: mockRes,
            failedReason: undefined,
            attemptsMade: 1,
        } as any;
        spyOn(rmImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        const res = await getStatus(IMPORT_ID, "owner@test.local");

        expect(res.state).toBe("completed");
        expect(res.progress).toBe(100);
        expect(res.result).toEqual(mockRes);
    });

    test("getStatus throws NotFoundError (404) status not found", async () => {
        spyOn(rmImportQueue, "getJob").mockResolvedValueOnce(undefined);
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
        spyOn(rmImportQueue, "getJob").mockResolvedValueOnce(mockJob);

        await expect(getStatus(IMPORT_ID, "attacker@test.local")).rejects.toThrow(/tidak ditemukan/i);
    });

    // Integration tests: supplier validation hits real DB
    test("preview: active supplier code passes validation (valid row)", async () => {
        await prisma.supplier.create({
            data: { code: "SUPTST-ACT", name: "Sup Test Active", slug: "sup-test-active", addresses: "" },
        });

        const mockRows = [
            ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "SUPPLIER", "PRICE"],
            ["RM-010", "Kain A", "Kain", "Meter", "SUPTST-ACT", "10000"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    test("preview: unknown supplier code marks row as invalid", async () => {
        const mockRows = [
            ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "SUPPLIER", "PRICE"],
            ["RM-011", "Kain B", "Kain", "Meter", "NOTEXIST", "10000"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(0);
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors).toContain('Supplier code "NOTEXIST" tidak ditemukan di sistem');
    });

    test("preview: soft-deleted supplier code marks row as invalid", async () => {
        await prisma.supplier.create({
            data: {
                code: "SUPTST-DEL", name: "Sup Test Deleted", slug: "sup-test-deleted",
                deleted_at: new Date(), addresses: "",
            },
        });

        const mockRows = [
            ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "SUPPLIER", "PRICE"],
            ["RM-012", "Kain C", "Kain", "Meter", "SUPTST-DEL", "10000"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(0);
        expect(res.invalid).toBe(1);
        expect(res.rows[0]!.errors).toContain('Supplier code "SUPTST-DEL" sudah dihapus, restore dulu via halaman Supplier');
    });

    test("preview: rows without supplier skip DB validation (no rows with supplier code)", async () => {
        const mockRows = [
            ["BARCODE", "MATERIAL NAME", "CATEGORY", "UOM", "PRICE"],
            ["RM-013", "Kain D", "Kain", "Meter", "10000"],
        ];
        spyOn(csv, "ParseCSV").mockReturnValueOnce(mockRows);
        spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

        const res = await preview(Buffer.from("dummy"), "owner@test.local");

        expect(res.valid).toBe(1);
        expect(res.invalid).toBe(0);
        expect(res.rows[0]!.errors).toHaveLength(0);
    });

    // ── Identity matrix integration tests (hit real DB) ──────────────────────────

    describe("RM Import Preview — identity matrix", () => {
        // Item master (T6): an item with the RM role; the old BARCODE header is the SKU alias (IM1b).
        const createRM = (input: { data: { slug: string; name: string; barcode: string; deleted_at?: Date } }) =>
            seedItem({ sku: input.data.barcode, slug: input.data.slug, name: input.data.name, roles: ["RM"], deleted_at: input.data.deleted_at ?? null });

        afterEach(async () => {
            await deleteItems({ sku: { startsWith: "MAT-" } });
            await deleteItemLeftovers("MAT-");
        });

        test("case 1: SLUG empty + BARCODE exists → warning 'akan di-update'", async () => {
            await createRM({
                data: { slug: "kain-mat-c1", name: "Kain C1", barcode: "MAT-C1-001" },
            });
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["", "MAT-C1-001", "Kain Update", "Kain", "Meter"],
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.valid).toBe(1);
            expect(res.rows[0]!.warnings).toContain("SKU sudah ada — akan di-update");
            expect(res.rows[0]!.errors).toHaveLength(0);
        });

        test("case 2: SLUG empty + BARCODE new → warning 'akan di-create'", async () => {
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["", "MAT-C2-NEW", "Brand New", "Kain", "Meter"],
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.valid).toBe(1);
            expect(res.rows[0]!.warnings).toContain("SKU baru — akan di-create");
            expect(res.rows[0]!.errors).toHaveLength(0);
        });

        test("case 3: SLUG found + BARCODE same → no error, no warning", async () => {
            await createRM({
                data: { slug: "kain-mat-c3", name: "Kain C3", barcode: "MAT-C3-001" },
            });
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["kain-mat-c3", "MAT-C3-001", "Kain C3 Updated", "Kain", "Meter"],
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.valid).toBe(1);
            expect(res.rows[0]!.errors).toHaveLength(0);
            expect(res.rows[0]!.warnings).toHaveLength(0);
        });

        test("case 4: SLUG found + BARCODE differs + new barcode free → warning barcode change", async () => {
            await createRM({
                data: { slug: "kain-mat-c4", name: "Kain C4", barcode: "MAT-C4-OLD" },
            });
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["kain-mat-c4", "MAT-C4-NEW", "Kain C4", "Kain", "Meter"],
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.valid).toBe(1);
            expect(res.rows[0]!.warnings.some(w => w.includes("SKU berubah"))).toBe(true);
            expect(res.rows[0]!.errors).toHaveLength(0);
        });

        test("case 5: SLUG found + BARCODE taken by another RM → error", async () => {
            await createRM({
                data: { slug: "kain-mat-c5a", name: "RM A", barcode: "MAT-C5-A" },
            });
            await createRM({
                data: { slug: "kain-mat-c5b", name: "RM B", barcode: "MAT-C5-B" },
            });
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["kain-mat-c5a", "MAT-C5-B", "RM A", "Kain", "Meter"], // slug=A but barcode=B (owned by another)
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.invalid).toBe(1);
            expect(res.rows[0]!.errors).toContain("SKU sudah dipakai barang lain");
        });

        test("case 6: SLUG not in DB → error with actionable message", async () => {
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["slug-tidak-ada", "MAT-C6-001", "Material", "Kain", "Meter"],
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.invalid).toBe(1);
            expect(res.rows[0]!.errors[0]).toMatch(/SLUG tidak dikenal/i);
        });

        test("restore notice: SLUG empty + BARCODE exists + deleted_at != null → restore warning", async () => {
            await createRM({
                data: { slug: "kain-mat-del", name: "Deleted RM", barcode: "MAT-DEL-001", deleted_at: new Date() },
            });
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["", "MAT-DEL-001", "Restored RM", "Kain", "Meter"],
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.valid).toBe(1);
            expect(res.rows[0]!.warnings.some(w => w.includes("di trash"))).toBe(true);
        });

        test("intra-file BARCODE dedup: same barcode two rows → both invalid", async () => {
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["", "MAT-DUP-001", "RM A", "Kain", "Meter"],
                ["", "MAT-DUP-001", "RM B", "Kain", "Meter"],
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.valid).toBe(0);
            expect(res.invalid).toBe(2);
            expect(res.rows[0]!.errors.some(e => e.includes("duplikat"))).toBe(true);
            expect(res.rows[1]!.errors.some(e => e.includes("duplikat"))).toBe(true);
        });

        test("count valid/invalid computed AFTER matrix (case 5 row becomes invalid after matrix)", async () => {
            await createRM({
                data: { slug: "kain-mat-post", name: "RM Post", barcode: "MAT-POST-B" },
            });
            // Row passes Zod but fails matrix (case 5)
            await createRM({
                data: { slug: "kain-mat-post2", name: "RM Post 2", barcode: "MAT-POST-A" },
            });
            spyOn(csv, "ParseCSV").mockReturnValueOnce([
                ["SLUG", "BARCODE", "MATERIAL NAME", "CATEGORY", "UOM"],
                ["kain-mat-post2", "MAT-POST-B", "RM Post 2", "Kain", "Meter"], // slug=post2, barcode=B → case 5
            ]);
            spyOn(ImportCacheService, "save").mockResolvedValueOnce(undefined);

            const res = await preview(Buffer.from("dummy"), "owner@test.local");

            expect(res.valid).toBe(0);
            expect(res.invalid).toBe(1);
        });
    });
});
