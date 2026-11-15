import { describe, expect, test, beforeEach, afterEach, vi } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { createFGImportWorker, processFGImportJob, upsertFGImportMasters } from "../../../../modules/application/inventory/fg/import/queue/import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { prisma } from "../../../../config/prisma.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import type { FGImportPreviewRow } from "../../../../modules/application/inventory/fg/import/import.schema.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg-item.fixture.js";

/*
 * FG import worker on the item master (plan T6). The pair cases of this file (revive of a paired RM, the
 * paired FG stock setting) are gone with the pair: an item is one row, and import revival with the role
 * keys is covered by import.item-master.test.ts (AB10).
 */

const IMPORT_ID = "11111111-2222-4333-8444-555555555555"; // valid RFC 4122 (worker Zod-parses payload)
const ACTOR_KEYS = [PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgDelete];

// Master values that only the batched master upsert tests create (D09, L145; plan N6).
const IWK_CATEGORIES = ["IWK-Batch A", "IWK-Batch B", "IWK-Batch C", "IWK-Batch D", "IWK-Batch E"];
const IWK_SIZES = [91001, 91002, 91003, 91004, 91005];
const IWK_UNITS = ["IWK-U1", "IWK-U2", "IWK-U3", "IWK-U4", "IWK-U5"];

async function cleanupIWK() {
    await deleteItems({ sku: { startsWith: "IWK-" } });
    await deleteItemLeftovers("IWK-");
    await prisma.itemCategory.deleteMany({ where: { OR: [{ name: { startsWith: "IWK-" } }, { slug: { startsWith: "iwk-batch-" } }] } });
    await prisma.unit.deleteMany({ where: { slug: { in: ["iwk-other-unit", ...IWK_UNITS.map((name) => normalizeSlug(name))] } } });
    await prisma.finishGoodSize.deleteMany({ where: { size: { in: IWK_SIZES } } });
}

async function createTestFG(opts: { code: string; slug?: string; deleted_at?: Date | null }) {
    return seedItem({ sku: opts.code, slug: opts.slug ?? normalizeSlug(`Test FG ${opts.code}`), deleted_at: opts.deleted_at ?? null, forecastParam: false });
}

function row(overrides: Partial<FGImportPreviewRow> & { code?: string } = {}): FGImportPreviewRow {
    const { code, ...rest } = overrides;
    return {
        slug: null,
        sku: code ?? `IWK-${crypto.randomUUID()}`,
        name: "Test Finished Good",
        gender: "UNISEX",
        size: 40,
        category: "IWK-Cat",
        uom: "PCS",
        distribution_percentage: 50,
        safety_percentage: 10,
        is_others: undefined,
        z_value: 1.65,
        lead_time: 14,
        errors: [],
        warnings: [],
        ...rest,
    };
}

function fakeJob(opts: { mode: "skip" | "update" }) {
    return {
        data: { import_id: IMPORT_ID, mode: opts.mode, actorEmail: "owner@test.local", actor_keys: ACTOR_KEYS },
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

const fgOf = (sku: string) => prisma.item.findUnique({
    where: { sku },
    include: { category: true, unit: true, fg_detail: { include: { size: true, forecast_param: true } } },
});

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

        await expect(processFGImportJob(fakeJob({ mode: "update" }))).rejects.toThrow(/cache/i);
    });

    test("processFGImportJob throws error when valid rows <= 0", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({ rows: [], total: 0, valid: 0, invalid: 0 });

        await expect(processFGImportJob(fakeJob({ mode: "update" }))).rejects.toThrow(/valid/i);
    });

    test("processFGImportJob processes valid rows and returns result", async () => {
        const uniqueCode = `IWK-W-${crypto.randomUUID()}`;
        seedCache([row({ code: uniqueCode })]);

        const res = await processFGImportJob(fakeJob({ mode: "skip" }));

        expect(res.total).toBe(1);
        expect(res.created).toBe(1);
        const created = await fgOf(uniqueCode);
        expect(created?.fg_detail?.forecast_param?.distribution_percentage.toNumber()).toBe(50);
        expect(created?.fg_detail?.forecast_param?.safety_percentage.toNumber()).toBe(10);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: uniqueCode } })).toBe(1);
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
        const items = await prisma.item.findMany({
            where: { sku: { startsWith: "IWK-MASTER-" } },
            select: { sku: true, category: { select: { slug: true } }, fg_detail: { select: { size: { select: { size: true } } } }, unit: { select: { slug: true } } },
            orderBy: { sku: "asc" },
        });
        expect(items.map((item) => [item.sku, item.category?.slug, item.fg_detail?.size?.size, item.unit?.slug])).toEqual([
            ["IWK-MASTER-0", "iwk-batch-a", 91001, "iwk-u1"],
            ["IWK-MASTER-1", "iwk-batch-b", 91002, "iwk-u2"],
            ["IWK-MASTER-2", "iwk-batch-c", 91003, "iwk-u3"],
            ["IWK-MASTER-3", "iwk-batch-d", 91004, "iwk-u4"],
            ["IWK-MASTER-4", "iwk-batch-e", 91005, "iwk-u5"],
            ["IWK-MASTER-DUP", "iwk-batch-a", 91001, "iwk-u1"],
        ]);
        expect(await prisma.itemCategory.count({ where: { slug: { startsWith: "iwk-batch-" } } })).toBe(5);
        expect(await prisma.finishGoodSize.count({ where: { size: { in: IWK_SIZES } } })).toBe(5);
    });

    test("upserts masters in chunks: 5 values with chunk size 2 run 3 chunks per kind (plan N6)", async () => {
        const existing = await prisma.itemCategory.create({ data: { slug: normalizeSlug(IWK_CATEGORIES[0]!), name: "IWK-old name" } });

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
        expect((await prisma.itemCategory.findUniqueOrThrow({ where: { id: existing.id } })).name).toBe(IWK_CATEGORIES[0]!);
        const units = await prisma.unit.findMany({ where: { id: { in: [...maps.unitMap.values()] } }, select: { name: true } });
        expect(units.map((unit) => unit.name).sort()).toEqual(IWK_UNITS);
    });

    test.each(["skip", "update"] as const)("blank cached slugs create distinct SKU rows in mode=%s", async (mode) => {
        seedCache([
            row({ slug: "", code: "IWK-BLANK-A" }),
            row({ slug: "   ", code: "IWK-BLANK-B" }),
            row({ slug: "", code: "IWK-BLANK-C" }),
        ]);

        const result = await processFGImportJob(fakeJob({ mode }));

        expect(result.created).toBe(3);
        expect(result.updated).toBe(0);
        expect(result.skipped).toBe(0);
        const created = await prisma.item.findMany({ where: { sku: { in: ["IWK-BLANK-A", "IWK-BLANK-B", "IWK-BLANK-C"] } } });
        expect(created).toHaveLength(3);
        expect(new Set(created.map((item) => item.slug)).size).toBe(3);
    });

    test("mode=update overwrites EDAR and SAFETY", async () => {
        const fg = await createTestFG({ code: "IWK-PERCENTAGE" });
        await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, distribution_percentage: 25, safety_percentage: 30 } });
        seedCache([row({ code: fg.sku, distribution_percentage: 125, safety_percentage: 150 })]);

        await processFGImportJob(fakeJob({ mode: "update" }));

        const updated = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: fg.id } });
        expect(updated.distribution_percentage.toNumber()).toBe(125);
        expect(updated.safety_percentage.toNumber()).toBe(150);
    });

    test("mode=update applies parsed zero defaults for missing percentages", async () => {
        const fg = await createTestFG({ code: "IWK-PERCENTAGE-ZERO" });
        await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, distribution_percentage: 25, safety_percentage: 30 } });
        seedCache([row({ code: fg.sku, distribution_percentage: 0, safety_percentage: 0 })]);

        await processFGImportJob(fakeJob({ mode: "update" }));

        const updated = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: fg.id } });
        expect(updated.distribution_percentage.toNumber()).toBe(0);
        expect(updated.safety_percentage.toNumber()).toBe(0);
    });

    test("counter akurat: mix create + update + slug row", async () => {
        await createTestFG({ code: "IWK-OLD" });
        const fgOld2 = await createTestFG({ code: "IWK-SLG" });
        seedCache([
            row({ code: "IWK-OLD", slug: null }),                 // update by SKU
            row({ code: "IWK-NEW", slug: null }),                 // create
            row({ code: "IWK-SLG", slug: fgOld2.slug }),          // update by slug
        ]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(result.created).toBe(1);
        expect(result.updated).toBe(2);
    });

    test("mode=skip: slug rows dilewati", async () => {
        const fg = await createTestFG({ code: "IWK-SKIP" });
        seedCache([row({ code: "IWK-SKIP", slug: fg.slug })]);

        const result = await processFGImportJob(fakeJob({ mode: "skip" }));

        expect(result.updated).toBe(0);
        expect(result.skipped).toBeGreaterThanOrEqual(1);
    });

    test("restore-from-trash: restored++ dan warning", async () => {
        const fg = await createTestFG({ code: "IWK-TRASH", deleted_at: new Date() });
        seedCache([row({ code: "IWK-TRASH", slug: null })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(result.restored).toBe(1);
        expect(result.warnings.some((w) => w.includes("dipulihkan dari trash"))).toBe(true);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
    });

    test("slug row tidak mengubah SKU existing", async () => {
        const fg = await createTestFG({ code: "IWK-R1" });
        seedCache([row({ code: "IWK-R2", slug: fg.slug })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));

        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const after = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(after.sku).toBe("IWK-R1");
        expect(after.slug).toBe(fg.slug); // write-once
    });

    test("new SKU row generates slug from name", async () => {
        const code = `IWK-SLUG-${crypto.randomUUID()}`;
        seedCache([row({ code, name: "Rose/01", slug: null })]);

        await processFGImportJob(fakeJob({ mode: "update" }));

        expect((await prisma.item.findUnique({ where: { sku: code } }))?.slug).toBe("rose01");
    });

    test("row missing Z VALUE/LEAD TIME (null) does not violate NOT NULL constraint on create", async () => {
        const uniqueCode = `IWK-NULLFC-${crypto.randomUUID()}`;
        seedCache([row({ code: uniqueCode, z_value: null, lead_time: null })]);

        const result = await processFGImportJob(fakeJob({ mode: "update" }));
        expect(result.created).toBe(1);

        const fg = await fgOf(uniqueCode);
        expect(fg?.fg_detail?.forecast_param?.z_value).toBeNull();
        expect(fg?.fg_detail?.forecast_param?.lead_time).toBeNull();
    });
});
