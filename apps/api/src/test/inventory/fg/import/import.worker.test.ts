import { describe, expect, test, beforeEach, afterEach, vi } from "bun:test";
import { createFGImportWorker, processFGImportJob } from "../../../../modules/application/inventory/fg/import/queue/import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { prisma } from "../../../../config/prisma.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type { FGImportPreviewRow } from "../../../../modules/application/inventory/fg/import/import.schema.js";

const IMPORT_ID = "11111111-2222-4333-8444-555555555555"; // valid RFC 4122 (worker Zod-parses payload)

async function cleanupIWK() {
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "IWK-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "IWK-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { name: { startsWith: "IWK-" } } });
}

async function createTestFG(opts: { code: string; slug?: string; deleted_at?: Date | null }) {
    return prisma.finishGood.create({
        data: {
            code: opts.code,
            name: `Test FG ${opts.code}`,
            slug: opts.slug ?? normalizeSlug(`Test FG ${opts.code}`),
            gender: "UNISEX",
            ...(opts.deleted_at !== undefined ? { deleted_at: opts.deleted_at } : {}),
        },
    });
}

function row(overrides: Partial<FGImportPreviewRow> = {}): FGImportPreviewRow {
    return {
        slug: overrides.slug ?? null,
        code: overrides.code ?? `IWK-${crypto.randomUUID()}`,
        name: overrides.name ?? "Test Finished Good",
        gender: overrides.gender ?? "UNISEX",
        size: overrides.size ?? 40,
        category: overrides.category ?? "IWK-Cat",
        uom: overrides.uom ?? "PCS",
        distribution_percentage: overrides.distribution_percentage ?? 50,
        safety_percentage: overrides.safety_percentage ?? 10,
        is_others: overrides.is_others ?? undefined,
        z_value: overrides.z_value ?? 1.65,
        lead_time: overrides.lead_time ?? 14,
        errors: [],
        warnings: [],
        ...overrides,
    };
}

function fakeJob(opts: { mode: "skip" | "update" }) {
    return {
        data: { import_id: IMPORT_ID, mode: opts.mode, actorEmail: "owner@test.local" },
        updateProgress: vi.fn(),
    } as any;
}

function seedCache(rows: FGImportPreviewRow[]) {
    vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({
        rows,
        total: rows.length,
        valid: rows.length,
        invalid: 0,
    });
    vi.spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce();
    vi.spyOn(ImportCacheService, "remove").mockResolvedValueOnce();
}

describe("FG Import Worker (Task 4 & 7)", () => {
    beforeEach(async () => {
        await cleanupIWK();
    });

    afterEach(async () => {
        await cleanupIWK();
    });

    test("createFGImportWorker returns a Worker instance", () => {
        const worker = createFGImportWorker();
        expect(worker).toBeDefined();
        expect(typeof worker.close).toBe("function");
        void worker.close();
    });

    test("processFGImportJob throws error when cache is missing", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);

        const mockJob = {
            data: { import_id: IMPORT_ID, mode: "update", actorEmail: "owner@test.local" },
            updateProgress: vi.fn(),
        } as any;

        await expect(processFGImportJob(mockJob)).rejects.toThrow(/cache/i);
    });

    test("processFGImportJob throws error when valid rows <= 0", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            rows: [],
            total: 5,
            valid: 0,
            invalid: 5,
        });

        const mockJob = {
            data: { import_id: IMPORT_ID, mode: "update", actorEmail: "owner@test.local" },
            updateProgress: vi.fn(),
        } as any;

        await expect(processFGImportJob(mockJob)).rejects.toThrow(/valid/i);
    });

    test("processFGImportJob processes valid rows and returns result", async () => {
        const uniqueCode = `IWK-W-${crypto.randomUUID()}`;
        const mockRows = [
            row({ code: uniqueCode }),
        ];

        seedCache(mockRows);

        const res = await processFGImportJob(fakeJob({ mode: "skip" }));

        expect(res.total).toBe(1);
        expect(res.created).toBe(1);

        const created = await prisma.finishGood.findFirst({
            where: { code: uniqueCode },
            include: { forecast_param: true },
        });
        expect(created?.forecast_param?.distribution_percentage.toNumber()).toBe(50);
        expect(created?.forecast_param?.safety_percentage.toNumber()).toBe(10);
    });

    test.each(["skip", "update"] as const)("blank cached slugs create distinct CODE rows in mode=%s", async (mode) => {
        seedCache([
            row({ slug: "", code: "IWK-BLANK-A" }),
            row({ slug: "   ", code: "IWK-BLANK-B" }),
            row({ slug: "", code: "IWK-BLANK-C" }),
        ]);

        const result = await processFGImportJob(fakeJob({ mode }));

        expect(result.created).toBe(3);
        expect(result.updated).toBe(0);
        expect(result.skipped).toBe(0);
        const created = await prisma.finishGood.findMany({
            where: { code: { in: ["IWK-BLANK-A", "IWK-BLANK-B", "IWK-BLANK-C"] } },
        });
        expect(created).toHaveLength(3);
        expect(new Set(created.map((fg) => fg.slug)).size).toBe(3);
    });

    test("mode=update overwrites EDAR and SAFETY", async () => {
        const fg = await createTestFG({ code: "IWK-PERCENTAGE" });
        await prisma.finishGoodForecastParam.create({
            data: {
                fg_id: fg.id,
                distribution_percentage: 25,
                safety_percentage: 30,
            },
        });
        seedCache([row({
            code: fg.code,
            distribution_percentage: 125,
            safety_percentage: 150,
        })]);

        await processFGImportJob(fakeJob({ mode: "update" }));

        const updated = await prisma.finishGoodForecastParam.findUniqueOrThrow({
            where: { fg_id: fg.id },
        });
        expect(updated.distribution_percentage.toNumber()).toBe(125);
        expect(updated.safety_percentage.toNumber()).toBe(150);
    });

    test("mode=update applies parsed zero defaults for missing percentages", async () => {
        const fg = await createTestFG({ code: "IWK-PERCENTAGE-ZERO" });
        await prisma.finishGoodForecastParam.create({
            data: {
                fg_id: fg.id,
                distribution_percentage: 25,
                safety_percentage: 30,
            },
        });
        seedCache([row({
            code: fg.code,
            distribution_percentage: 0,
            safety_percentage: 0,
        })]);

        await processFGImportJob(fakeJob({ mode: "update" }));

        const updated = await prisma.finishGoodForecastParam.findUniqueOrThrow({
            where: { fg_id: fg.id },
        });
        expect(updated.distribution_percentage.toNumber()).toBe(0);
        expect(updated.safety_percentage.toNumber()).toBe(0);
    });

    test("counter akurat: mix create + update + slug row", async () => {
        await createTestFG({ code: "IWK-OLD" });
        const fgOld2 = await createTestFG({ code: "IWK-SLG" });
        seedCache([
            row({ code: "IWK-OLD", slug: null }),                 // update by code
            row({ code: "IWK-NEW", slug: null }),                 // create
            row({ code: "IWK-REN", slug: fgOld2.slug }),          // update by slug
        ]);
        const result = await processFGImportJob(fakeJob({ mode: "update" }));
        expect(result.created).toBe(1);
        expect(result.updated).toBe(2);
    });

    test("mode=skip: slug rows dilewati", async () => {
        const fg = await createTestFG({ code: "IWK-SKIP" });
        seedCache([row({ code: "IWK-SKIP2", slug: fg.slug })]);
        const result = await processFGImportJob(fakeJob({ mode: "skip" }));
        expect(result.updated).toBe(0);
        expect(result.skipped).toBeGreaterThanOrEqual(1);
    });

    test("restore-from-trash: restored++ dan warning", async () => {
        const fg = await createTestFG({ code: "IWK-TRASH" });
        await prisma.finishGood.update({ where: { id: fg.id }, data: { deleted_at: new Date() } });
        seedCache([row({ code: "IWK-TRASH", slug: null })]);
        const result = await processFGImportJob(fakeJob({ mode: "update" }));
        expect(result.restored).toBe(1);
        expect(result.warnings.some((w) => w.includes("dipulihkan dari trash"))).toBe(true);
        const after = await prisma.finishGood.findUnique({ where: { id: fg.id } });
        expect(after!.deleted_at).toBeNull();
    });

    test("slug row tidak mengubah code existing", async () => {
        const fg = await createTestFG({ code: "IWK-R1" });
        seedCache([row({ code: "IWK-R2", slug: fg.slug })]);
        const result = await processFGImportJob(fakeJob({ mode: "update" }));
        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const after = await prisma.finishGood.findUnique({ where: { id: fg.id } });
        expect(after!.code).toBe("IWK-R1");
        expect(after!.slug).toBe(fg.slug); // write-once
    });

    test("keeps the paired FG stock setting on update and writes off on create (FG README F1)", async () => {
        const fg = await createTestFG({ code: "IWK-PFS-ON" });
        await prisma.finishGood.update({ where: { id: fg.id }, data: { count_fg_stock_in_rm_planning: true } });
        seedCache([row({ code: "IWK-PFS-ON", name: "Renamed PFS" }), row({ code: "IWK-PFS-NEW" })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(result.updated).toBe(1);
        expect(result.created).toBe(1);
        const after = await prisma.finishGood.findMany({
            where: { code: { in: ["IWK-PFS-ON", "IWK-PFS-NEW"] } },
            select: { code: true, name: true, count_fg_stock_in_rm_planning: true },
            orderBy: { code: "asc" },
        });
        expect(after).toEqual([
            { code: "IWK-PFS-NEW", name: "Test Finished Good", count_fg_stock_in_rm_planning: false },
            { code: "IWK-PFS-ON", name: "Renamed PFS", count_fg_stock_in_rm_planning: true },
        ]);
    });

    test("new code row generates slug from name", async () => {
        const code = `IWK-SLUG-${crypto.randomUUID()}`;
        seedCache([row({ code, name: "Rose/01", slug: null })]);

        await processFGImportJob(fakeJob({ mode: "update" }));

        const after = await prisma.finishGood.findUnique({ where: { code } });
        expect(after?.slug).toBe("rose01");
    });

    test("row missing Z VALUE/LEAD TIME (null) does not violate NOT NULL constraint on create", async () => {
        const uniqueCode = `IWK-NULLFC-${crypto.randomUUID()}`;
        seedCache([row({ code: uniqueCode, z_value: null, lead_time: null })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));
        expect(result.created).toBe(1);

        const fg = await prisma.finishGood.findFirst({
            where: { code: uniqueCode },
            include: { forecast_param: true },
        });
        expect(fg?.forecast_param?.z_value).toBeNull();
        expect(fg?.forecast_param?.lead_time).toBeNull();
    });
});
