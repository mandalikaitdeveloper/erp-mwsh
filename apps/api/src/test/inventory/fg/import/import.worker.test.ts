import { describe, expect, test, beforeEach, afterEach, afterAll, spyOn, vi } from "bun:test";
import { createFGImportWorker, processFGImportJob, upsertFGImportMasters } from "../../../../modules/application/inventory/fg/import/queue/import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { prisma } from "../../../../config/prisma.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type { FGImportPreviewRow } from "../../../../modules/application/inventory/fg/import/import.schema.js";
import * as rmSheetQueue from "../../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { pairTestUnitId } from "../../../fixtures/pair-unit.js";

const IMPORT_ID = "11111111-2222-4333-8444-555555555555"; // valid RFC 4122 (worker Zod-parses payload)

async function cleanupIWK() {
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "rm-iwk-" } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: "IWK-" } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "IWK-" } } });
    await prisma.finishGoodCategory.deleteMany({ where: { OR: [{ name: { startsWith: "IWK-" } }, { slug: { startsWith: "iwk-batch-" } }] } });
    await prisma.unit.deleteMany({ where: { slug: { in: ["iwk-other-unit", ...IWK_UNITS.map((name) => normalizeSlug(name))] } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: IWK_SIZES } } });
}

// Master values that only the batched master upsert tests create (D09, L145; plan N6).
const IWK_CATEGORIES = ["IWK-Batch A", "IWK-Batch B", "IWK-Batch C", "IWK-Batch D", "IWK-Batch E"];
const IWK_SIZES = [91001, 91002, 91003, 91004, 91005];
const IWK_UNITS = ["IWK-U1", "IWK-U2", "IWK-U3", "IWK-U4", "IWK-U5"];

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

    test("creates each new category, size, and unit once and links every FG (D09)", async () => {
        const rows = IWK_CATEGORIES.map((category, index) => row({
            code: `IWK-MASTER-${index}`, category, size: IWK_SIZES[index]!, uom: IWK_UNITS[index]!,
        }));
        // Two names with one slug map to one category, as the per-row upsert did.
        rows.push(row({ code: "IWK-MASTER-DUP", category: "iwk-batch a", size: IWK_SIZES[0]!, uom: IWK_UNITS[0]! }));
        seedCache(rows);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(result.created).toBe(6);
        const fgs = await prisma.finishGood.findMany({
            where: { code: { startsWith: "IWK-MASTER-" } },
            select: { code: true, category: { select: { slug: true } }, size: { select: { size: true } }, unit: { select: { slug: true } } },
            orderBy: { code: "asc" },
        });
        expect(fgs.map((fg) => [fg.code, fg.category?.slug, fg.size?.size, fg.unit?.slug])).toEqual([
            ["IWK-MASTER-0", "iwk-batch-a", 91001, "iwk-u1"],
            ["IWK-MASTER-1", "iwk-batch-b", 91002, "iwk-u2"],
            ["IWK-MASTER-2", "iwk-batch-c", 91003, "iwk-u3"],
            ["IWK-MASTER-3", "iwk-batch-d", 91004, "iwk-u4"],
            ["IWK-MASTER-4", "iwk-batch-e", 91005, "iwk-u5"],
            ["IWK-MASTER-DUP", "iwk-batch-a", 91001, "iwk-u1"],
        ]);
        expect(await prisma.finishGoodCategory.count({ where: { slug: { startsWith: "iwk-batch-" } } })).toBe(5);
        expect(await prisma.finishGoodSize.count({ where: { size: { in: IWK_SIZES } } })).toBe(5);
    });

    test("upserts masters in chunks: 5 values with chunk size 2 run 3 chunks per kind (plan N6)", async () => {
        const existing = await prisma.finishGoodCategory.create({ data: { slug: normalizeSlug(IWK_CATEGORIES[0]!), name: "IWK-old name" } });

        const maps = await prisma.$transaction((tx) => upsertFGImportMasters(tx, {
            categoryNames: new Set(IWK_CATEGORIES),
            sizes: new Set(IWK_SIZES),
            uomNames: new Set(IWK_UNITS),
        }, 2));

        expect([...maps.categoryMap.keys()]).toEqual(IWK_CATEGORIES);
        expect([...maps.sizeMap.keys()]).toEqual(IWK_SIZES);
        expect([...maps.unitMap.keys()]).toEqual(IWK_UNITS);
        expect(maps.categoryMap.get(IWK_CATEGORIES[0]!)).toBe(existing.id);
        // The update branch keeps the per-row behavior: the import name replaces the old name.
        expect((await prisma.finishGoodCategory.findUniqueOrThrow({ where: { id: existing.id } })).name).toBe(IWK_CATEGORIES[0]!);
        const units = await prisma.unit.findMany({ where: { id: { in: [...maps.unitMap.values()] } }, select: { name: true } });
        expect(units.map((unit) => unit.name).sort()).toEqual(IWK_UNITS);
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

// FG README T7 (issue #255): an import that revives a trashed FG restores its trashed paired RM, as T4 does.
describe("FG import revive with the paired RM (T7)", () => {
    const rmSheetSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");
    const PAIR_UOM = "Test Pair Unit";

    beforeEach(async () => {
        await cleanupIWK();
        rmSheetSpy.mockClear();
        rmSheetSpy.mockImplementation(async () => {});
    });

    afterEach(cleanupIWK);

    afterAll(() => rmSheetSpy.mockRestore());

    async function createPair(code: string, opts: { fgDeleted: boolean; rmDeleted: boolean }) {
        const unit_id = await pairTestUnitId();
        const deletedAt = new Date();
        const fg = await prisma.finishGood.create({
            data: { code, slug: code.toLowerCase(), name: `FG ${code}`, gender: "UNISEX", unit_id, deleted_at: opts.fgDeleted ? deletedAt : null },
            select: { id: true, slug: true, code: true },
        });
        const rm = await prisma.rawMaterial.create({
            data: { slug: `rm-${code.toLowerCase()}`, barcode: code, name: `RM ${code}`, unit_id, paired_fg_id: fg.id, deleted_at: opts.rmDeleted ? deletedAt : null },
            select: { id: true, slug: true },
        });
        return { fg, rm };
    }

    const rmDeletedAt = async (id: string) => (await prisma.rawMaterial.findUniqueOrThrow({ where: { id } })).deleted_at;

    test("update mode restores the trashed paired RM of a revived FG and syncs its sheet row", async () => {
        const { fg, rm } = await createPair("IWK-RV-1", { fgDeleted: true, rmDeleted: true });
        seedCache([row({ code: fg.code, slug: fg.slug, uom: PAIR_UOM })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(result.restored).toBe(1);
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
        expect(await rmDeletedAt(rm.id)).toBeNull();
        expect(result.warnings).toContain(`RM IWK-RV-1 dipulihkan bersama FG ${fg.code}`);
        expect(rmSheetSpy.mock.calls).toEqual([[{ action: "upsert", rawMaterialId: rm.id }]]);
    });

    test("restores the paired RM of several revived FG in one chunk with one sheet job each", async () => {
        const first = await createPair("IWK-RV-6", { fgDeleted: true, rmDeleted: true });
        const second = await createPair("IWK-RV-7", { fgDeleted: true, rmDeleted: true });
        seedCache([row({ code: first.fg.code, slug: null, uom: PAIR_UOM }), row({ code: second.fg.code, slug: second.fg.slug, uom: PAIR_UOM })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(await rmDeletedAt(first.rm.id)).toBeNull();
        expect(await rmDeletedAt(second.rm.id)).toBeNull();
        expect(result.warnings.filter((w) => w.includes("dipulihkan bersama FG"))).toHaveLength(2);
        expect(rmSheetSpy.mock.calls.map(([payload]) => payload).sort((x, y) => x.rawMaterialId.localeCompare(y.rawMaterialId)))
            .toEqual([first.rm.id, second.rm.id].sort().map((id) => ({ action: "upsert", rawMaterialId: id })));
    });

    test("update mode by CODE restores the trashed paired RM too", async () => {
        const { fg, rm } = await createPair("IWK-RV-2", { fgDeleted: true, rmDeleted: true });
        seedCache([row({ code: fg.code, slug: null, uom: PAIR_UOM })]);

        await processFGImportJob(fakeJob({ mode: "update" }));

        expect(await rmDeletedAt(rm.id)).toBeNull();
    });

    test("keeps the trashed paired RM of an FG that was live before the import (D3)", async () => {
        const { fg, rm } = await createPair("IWK-RV-3", { fgDeleted: false, rmDeleted: true });
        seedCache([row({ code: fg.code, slug: fg.slug, uom: PAIR_UOM })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(result.updated).toBe(1);
        expect(await rmDeletedAt(rm.id)).not.toBeNull();
        expect(rmSheetSpy).not.toHaveBeenCalled();
    });

    test("skip mode keeps the FG and its paired RM in trash", async () => {
        const { fg, rm } = await createPair("IWK-RV-4", { fgDeleted: true, rmDeleted: true });
        seedCache([row({ code: fg.code, slug: null, uom: PAIR_UOM })]);

        await processFGImportJob(fakeJob({ mode: "skip" }));

        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).not.toBeNull();
        expect(await rmDeletedAt(rm.id)).not.toBeNull();
        expect(rmSheetSpy).not.toHaveBeenCalled();
    });

    test("keeps the paired RM in trash when the pair unit guard skips the row (P12)", async () => {
        const { fg, rm } = await createPair("IWK-RV-5", { fgDeleted: true, rmDeleted: true });
        seedCache([row({ code: fg.code, slug: fg.slug, uom: "IWK Other Unit" })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).not.toBeNull();
        expect(await rmDeletedAt(rm.id)).not.toBeNull();
        expect(rmSheetSpy).not.toHaveBeenCalled();
        // The counter comes from the rows the upsert revived under the lock, not from the read before it.
        expect(result.restored).toBe(0);
        expect(result.warnings.some((w) => w.includes("dipulihkan dari trash"))).toBe(false);
    });
});
