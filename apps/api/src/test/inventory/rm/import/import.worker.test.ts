import { describe, expect, test, beforeEach, afterAll, vi } from "bun:test";
import { processRMImportJob } from "../../../../modules/application/inventory/rm/import/queue/rm-import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { rmImportQueue } from "../../../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
import { redisClient } from "../../../../config/redis.js";
import { prisma } from "../../../../config/prisma.js";

const IMPORT_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

const makeJob = (mode: "skip" | "update" = "update") =>
    ({
        data: { import_id: IMPORT_ID, mode, actorEmail: "worker-test@example.com" },
        updateProgress: vi.fn(),
    }) as unknown as Parameters<typeof processRMImportJob>[0]; // reason: mocking BullMQ Job partial for unit test

afterAll(async () => {
    await rmImportQueue.close();
    await prisma.supplierMaterial.deleteMany({ where: { raw_material: { barcode: { startsWith: "TEST-" } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: "TEST-" } } });
    // Every fixture supplier of this file uses one of these slug prefixes. `sup-` alone missed
    // `othersup-` and `importsup-`, so a killed run handed those rows to the next run.
    await prisma.supplier.deleteMany({
        where: {
            code: { startsWith: "S" },
            OR: [
                { slug: { startsWith: "sup-" } },
                { slug: { startsWith: "othersup-" } },
                { slug: { startsWith: "importsup-" } },
            ],
        },
    });
    const keys = await redisClient.keys("*rm-import*");
    if (keys.length > 0) await redisClient.del(...keys);
});

beforeEach(() => {
    vi.restoreAllMocks();
});

describe("processRMImportJob — cache guard", () => {
    test("throws when cache is missing", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce(null);
        await expect(processRMImportJob(makeJob())).rejects.toThrow(/cache/i);
    });

    test("throws when valid rows = 0", async () => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            rows: [], total: 3, valid: 0, invalid: 3, createdAt: Date.now(),
        });
        vi.spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(undefined);
        await expect(processRMImportJob(makeJob())).rejects.toThrow(/valid/i);
    });
});

describe("processRMImportJob — DB integration", () => {
    const barcode = () => `TEST-${crypto.randomUUID().slice(0, 8)}`;

    const mockCacheWithRows = (rows: object[]) => {
        vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            rows,
            total: rows.length,
            valid: rows.length,
            invalid: 0,
            createdAt: Date.now(),
        });
        vi.spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(undefined);
        vi.spyOn(ImportCacheService, "remove").mockResolvedValueOnce(undefined);
        vi.spyOn(redisClient, "del").mockResolvedValueOnce(1);
    };

    const makeRow = (overrides: object = {}) => ({
        slug:      null,
        barcode:   barcode(),
        name:      "Test Material",
        category:  "Test Category",
        unit:      "KG",
        min_buy:   10,
        min_stock: 5,
        lead_time: 7,
        supplier:  null,
        price:     50000,
        errors:    [],
        warnings:  [],
        is_others: undefined,
        ...overrides,
    });

    test("worker rejects edits to FFO-linked material without fragrance permission", async () => {
        const bc = barcode();
        const supplier = await prisma.supplier.create({ data: { code: `S-${bc}`, slug: `sup-${bc}`, name: "Restricted FFO", is_fragrance: true } });
        const rm = await prisma.rawMaterial.create({ data: { slug: `rm-${bc}`, barcode: bc, name: "Protected original", supplier_materials: { create: { supplier_id: supplier.id, currency: supplier.currency, unit_price: 1 } } } });
        mockCacheWithRows([makeRow({ slug: rm.slug, barcode: bc, name: "Unauthorized edit" })]);
        await expect(processRMImportJob(makeJob())).rejects.toThrow("Tidak memiliki akses");
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).name).toBe("Protected original");
    });

    test("creates category, unit and inserts raw material (no supplier)", async () => {
        const bc  = barcode();
        const cat = `Cat-${bc}`;
        const u   = `Unit-${bc}`;
        mockCacheWithRows([makeRow({ barcode: bc, category: cat, unit: u, supplier: null })]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        expect(result.updated).toBe(0);

        const rm   = await prisma.rawMaterial.findUnique({ where: { barcode: bc } });
        const unit = await prisma.unit.findFirst({ where: { name: u } });
        const c    = await prisma.rawMatCategories.findFirst({ where: { name: cat } });
        expect(rm).not.toBeNull();
        expect(unit).not.toBeNull();
        expect(c).not.toBeNull();
        expect(rm?.is_others).toBe(false);
    });

    test.each(["skip", "update"] as const)("blank cached slugs create distinct BARCODE rows in mode=%s", async (mode) => {
        const barcodes = [barcode(), barcode(), barcode()];
        mockCacheWithRows(barcodes.map((bc, index) => makeRow({
            barcode: bc, slug: index === 1 ? "   " : "",
        })));
        const result = await processRMImportJob(makeJob(mode));
        expect(result.created).toBe(3);
        expect(result.updated).toBe(0);
        expect(result.skipped).toBe(0);
        const created = await prisma.rawMaterial.findMany({ where: { barcode: { in: barcodes } } });
        expect(created).toHaveLength(3);
        expect(new Set(created.map((rm) => rm.slug)).size).toBe(3);
    });

    test("new row persists explicit forecast eligibility", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc, is_others: true })]);
        await processRMImportJob(makeJob("update"));
        expect((await prisma.rawMaterial.findUnique({ where: { barcode: bc } }))?.is_others).toBe(true);
    });

    test("blank update preserves existing forecast eligibility", async () => {
        const bc = barcode();
        const existing = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `forecast-${bc.toLowerCase()}`, name: "Forecast Existing", is_others: true },
        });
        mockCacheWithRows([makeRow({ slug: existing.slug, barcode: bc, is_others: undefined })]);
        await processRMImportJob(makeJob("update"));
        expect((await prisma.rawMaterial.findUnique({ where: { id: existing.id } }))?.is_others).toBe(true);
    });

    test("explicit FALSE update disables forecast eligibility", async () => {
        const bc = barcode();
        const existing = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `forecast-false-${bc.toLowerCase()}`, name: "Forecast Existing", is_others: true },
        });
        mockCacheWithRows([makeRow({ slug: existing.slug, barcode: bc, is_others: false })]);
        await processRMImportJob(makeJob("update"));
        expect((await prisma.rawMaterial.findUnique({ where: { id: existing.id } }))?.is_others).toBe(false);
    });

    test("skip mode leaves existing forecast eligibility unchanged", async () => {
        const bc = barcode();
        const existing = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `forecast-skip-${bc.toLowerCase()}`, name: "Forecast Existing", is_others: true },
        });
        mockCacheWithRows([makeRow({ slug: existing.slug, barcode: bc, is_others: false })]);
        await processRMImportJob(makeJob("skip"));
        expect((await prisma.rawMaterial.findUnique({ where: { id: existing.id } }))?.is_others).toBe(true);
    });

    test("new row persists z_value into a RawMaterialForecastParam row", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc, z_value: 1.8 })]);
        await processRMImportJob(makeJob("update"));
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { barcode: bc } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(Number(param?.z_value)).toBe(1.8);
    });

    test("blank z_value on a create leaves no RawMaterialForecastParam row (matches single-record create())", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc, z_value: undefined })]);
        await processRMImportJob(makeJob("update"));
        const rm = await prisma.rawMaterial.findUniqueOrThrow({ where: { barcode: bc } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(param).toBeNull();
    });

    test("blank z_value on an update preserves the existing override", async () => {
        const bc = barcode();
        const existing = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `zvalue-${bc.toLowerCase()}`, name: "ZValue Existing" },
        });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: existing.id, z_value: 2.1 } });
        mockCacheWithRows([makeRow({ slug: existing.slug, barcode: bc, z_value: undefined })]);
        await processRMImportJob(makeJob("update"));
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: existing.id } });
        expect(Number(param?.z_value)).toBe(2.1);
    });

    test("explicit z_value on an update overwrites the existing override", async () => {
        const bc = barcode();
        const existing = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `zvalue-ow-${bc.toLowerCase()}`, name: "ZValue Overwrite" },
        });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: existing.id, z_value: 2.1 } });
        mockCacheWithRows([makeRow({ slug: existing.slug, barcode: bc, z_value: 1.5 })]);
        await processRMImportJob(makeJob("update"));
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: existing.id } });
        expect(Number(param?.z_value)).toBe(1.5);
    });

    test("links existing supplier by code and sets is_preferred", async () => {
        const bc      = barcode();
        const supCode = `S${bc.slice(-5).toUpperCase()}`;
        const sup = await prisma.supplier.create({
            data: { code: supCode, name: `Sup-${bc}`, slug: `sup-${bc}`, addresses: "" },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: supCode })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        const sm = await prisma.supplierMaterial.findFirst({ where: { supplier_id: sup.id } });
        expect(sm).not.toBeNull();
        expect(sm!.is_preferred).toBe(true);
    });

    test("soft-deleted supplier code → warning, no supplier_material created", async () => {
        const bc      = barcode();
        const supCode = `S${bc.slice(-4).toUpperCase()}D`;
        await prisma.supplier.create({
            data: {
                code: supCode, name: `SoftDel-${bc}`,
                slug: `softdel-${bc.toLowerCase()}`, deleted_at: new Date(), addresses: "",
            },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: supCode })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.warnings.some((w) => w.includes(supCode))).toBe(true);
        const sm = await prisma.supplierMaterial.findFirst({
            where: { raw_material: { barcode: bc } },
        });
        expect(sm).toBeNull();
        const stillDeleted = await prisma.supplier.findFirst({ where: { code: supCode } });
        expect(stillDeleted?.deleted_at).not.toBeNull();
    });

    test("mode=update: updates existing raw material", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc, name: "Original Name" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        mockCacheWithRows([makeRow({ barcode: bc, name: "Updated Name" })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const rm = await prisma.rawMaterial.findUnique({ where: { barcode: bc } });
        expect(rm?.name).toBe("Updated Name");
    });

    test("mode=skip: skips existing raw material", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc, name: "Original" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        mockCacheWithRows([makeRow({ barcode: bc, name: "Should Not Update" })]);
        const result = await processRMImportJob(makeJob("skip"));

        expect(result.skipped).toBe(1);
        expect(result.created).toBe(0);
        const rm = await prisma.rawMaterial.findUnique({ where: { barcode: bc } });
        expect(rm?.name).toBe("Original");
    });

    test("deduplicates barcode: last occurrence wins", async () => {
        const bc = barcode();
        mockCacheWithRows([
            makeRow({ barcode: bc, name: "First" }),
            makeRow({ barcode: bc, name: "Second" }),
        ]);
        await processRMImportJob(makeJob("update"));

        const rm = await prisma.rawMaterial.findUnique({ where: { barcode: bc } });
        expect(rm?.name).toBe("Second");
    });

    test("restores soft-deleted raw material (mode=update)", async () => {
        const bc = barcode();
        await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `test-${bc}`, name: "Deleted RM", deleted_at: new Date() },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: null })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.restored).toBe(1);
        const rm = await prisma.rawMaterial.findUnique({ where: { barcode: bc } });
        expect(rm?.deleted_at).toBeNull();
    });

    test("is_preferred reset: imported supplier code becomes preferred", async () => {
        const bc = barcode();
        const rm = await prisma.rawMaterial.create({
            data: { barcode: bc, slug: `pref-${bc}`, name: "Pref Test" },
        });
        const sup1 = await prisma.supplier.create({
            data: { code: `S${bc.slice(-5).toUpperCase()}O`, name: `OtherSup-${bc}`, slug: `othersup-${bc}`, addresses: "" },
        });
        await prisma.supplierMaterial.create({
            data: { supplier_id: sup1.id, currency: sup1.currency, raw_material_id: rm.id, unit_price: 1000, is_preferred: true },
        });

        const sup2Code = `S${bc.slice(-5).toUpperCase()}I`;
        await prisma.supplier.create({
            data: { code: sup2Code, name: `ImportSup-${bc}`, slug: `importsup-${bc}`, addresses: "" },
        });

        mockCacheWithRows([makeRow({ barcode: bc, supplier: sup2Code })]);
        await processRMImportJob(makeJob("update"));

        const old = await prisma.supplierMaterial.findFirst({
            where: { supplier_id: sup1.id, raw_material_id: rm.id },
        });
        expect(old?.is_preferred).toBe(false);

        const sup2 = await prisma.supplier.findFirst({ where: { code: sup2Code } });
        const newSm = await prisma.supplierMaterial.findFirst({
            where: { supplier_id: sup2!.id, raw_material_id: rm.id },
        });
        expect(newSm?.is_preferred).toBe(true);
    });

    test("idempotent: import twice produces updated count on second run", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ barcode: bc })]);
        const r1 = await processRMImportJob(makeJob("update"));
        expect(r1.created).toBe(1);

        vi.restoreAllMocks();
        mockCacheWithRows([makeRow({ barcode: bc })]);
        const r2 = await processRMImportJob(makeJob("update"));
        expect(r2.updated).toBe(1);
        expect(r2.created).toBe(0);
    });

    test("two-phase: row with slug → updated via Phase U", async () => {
        const bc   = barcode();
        const slug = `test-slug-${bc.toLowerCase()}`;
        await prisma.rawMaterial.create({
            data: { slug, name: "Existing RM", barcode: bc },
        });
        const row = makeRow({ slug, barcode: bc, name: "Updated Name" });
        mockCacheWithRows([row]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const updated = await prisma.rawMaterial.findUnique({ where: { slug } });
        expect(updated!.name).toBe("Updated Name");
        expect(updated!.updated_by).toBe("worker-test@example.com");
    });

    test("two-phase: row without slug → inserted/updated via Phase I", async () => {
        const bc  = barcode();
        const row = makeRow({ slug: null, barcode: bc });
        mockCacheWithRows([row]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        const created = await prisma.rawMaterial.findUnique({ where: { barcode: bc } });
        expect(created!.updated_by).toBe("worker-test@example.com");
    });

    test("mode=skip: slug row skipped, new barcode row created", async () => {
        const bcExisting  = barcode();
        const bcNew       = barcode();
        const slug        = `test-skip-${bcExisting.toLowerCase()}`;
        await prisma.rawMaterial.create({
            data: { slug, name: "Existing", barcode: bcExisting },
        });

        const slugRow = makeRow({ slug, barcode: bcExisting, name: "Updated Name" });
        const newRow  = makeRow({ slug: null, barcode: bcNew });
        mockCacheWithRows([slugRow, newRow]);

        const result = await processRMImportJob(makeJob("skip"));

        expect(result.skipped).toBe(1);
        expect(result.created).toBe(1);
        const unchanged = await prisma.rawMaterial.findUnique({ where: { slug } });
        expect(unchanged!.name).toBe("Existing"); // not "Updated Name"
    });
});
