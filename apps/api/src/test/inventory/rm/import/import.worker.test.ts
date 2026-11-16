import { describe, expect, test, beforeEach, afterAll, vi } from "bun:test";
import { processRMImportJob } from "../../../../modules/application/inventory/rm/import/queue/rm-import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { rmImportQueue } from "../../../../modules/application/inventory/rm/import/queue/rm-import.queue.js";
import { redisClient } from "../../../../config/redis.js";
import { prisma } from "../../../../config/prisma.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../fg/fg-item.fixture.js";

const IMPORT_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const RM_KEYS = [PERMISSIONS.inventory.rmWrite, PERMISSIONS.inventory.rmDelete];

const makeJob = (mode: "skip" | "update" = "update", fragrance = true) =>
    ({
        data: {
            import_id: IMPORT_ID, mode, actorEmail: "worker-test@example.com",
            actor_keys: fragrance ? [...RM_KEYS, PERMISSIONS.supplier.fragranceRead] : RM_KEYS,
        },
        updateProgress: vi.fn(),
    }) as unknown as Parameters<typeof processRMImportJob>[0]; // reason: mocking BullMQ Job partial for unit test

/** Item master (T6): an item with the RM role; `sku` replaces the old barcode (IM1b). */
const createRM = (input: { data: { sku: string; slug: string; name: string; is_others?: boolean; deleted_at?: Date } }) =>
    seedItem({ sku: input.data.sku, slug: input.data.slug, name: input.data.name, roles: ["RM"], is_others: input.data.is_others, deleted_at: input.data.deleted_at ?? null });

afterAll(async () => {
    await rmImportQueue.close();
    await deleteItems({ sku: { startsWith: "TEST-" } });
    await deleteItemLeftovers("TEST-");
    await prisma.supplier.deleteMany({ where: { code: { startsWith: "S" }, slug: { startsWith: "sup-" } } });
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
        sku:       barcode(),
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

    test("worker skips an edit of an FFO-linked material without fragrance permission (IM19 row error)", async () => {
        const bc = barcode();
        const supplier = await prisma.supplier.create({ data: { code: `S-${bc}`, slug: `sup-${bc}`, name: "Restricted FFO", is_fragrance: true } });
        const rm = await createRM({ data: { slug: `rm-${bc.toLowerCase()}`, sku: bc, name: "Protected original" } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: rm.id, currency: supplier.currency, unit_price: 1 } });
        mockCacheWithRows([makeRow({ slug: rm.slug, sku: bc, name: "Unauthorized edit" })]);

        const result = await processRMImportJob(makeJob("update", false));

        expect(result.updated).toBe(0);
        expect(result.warnings.some((w) => w.includes("Tidak memiliki akses"))).toBe(true);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).name).toBe("Protected original");
    });

    test("creates category, unit and inserts raw material (no supplier)", async () => {
        const bc  = barcode();
        const cat = `Cat-${bc}`;
        const u   = `Unit-${bc}`;
        mockCacheWithRows([makeRow({ sku: bc, category: cat, unit: u, supplier: null })]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        expect(result.updated).toBe(0);

        const rm   = await prisma.item.findUnique({ where: { sku: bc } });
        const unit = await prisma.unit.findFirst({ where: { name: u } });
        const c    = await prisma.itemCategory.findFirst({ where: { name: cat } });
        expect(rm).not.toBeNull();
        expect(unit).not.toBeNull();
        expect(c).not.toBeNull();
        expect(rm?.is_others).toBe(false);
    });

    test.each(["skip", "update"] as const)("blank cached slugs create distinct BARCODE rows in mode=%s", async (mode) => {
        const barcodes = [barcode(), barcode(), barcode()];
        mockCacheWithRows(barcodes.map((bc, index) => makeRow({
            sku: bc, slug: index === 1 ? "   " : "",
        })));
        const result = await processRMImportJob(makeJob(mode));
        expect(result.created).toBe(3);
        expect(result.updated).toBe(0);
        expect(result.skipped).toBe(0);
        const created = await prisma.item.findMany({ where: { sku: { in: barcodes } } });
        expect(created).toHaveLength(3);
        expect(new Set(created.map((rm) => rm.slug)).size).toBe(3);
    });

    test("new row persists explicit forecast eligibility", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ sku: bc, is_others: true })]);
        await processRMImportJob(makeJob("update"));
        expect((await prisma.item.findUnique({ where: { sku: bc } }))?.is_others).toBe(true);
    });

    test("blank update preserves existing forecast eligibility", async () => {
        const bc = barcode();
        const existing = await createRM({
            data: { sku: bc, slug: `forecast-${bc.toLowerCase()}`, name: "Forecast Existing", is_others: true },
        });
        mockCacheWithRows([makeRow({ slug: existing.slug, sku: bc, is_others: undefined })]);
        await processRMImportJob(makeJob("update"));
        expect((await prisma.item.findUnique({ where: { id: existing.id } }))?.is_others).toBe(true);
    });

    test("explicit FALSE update disables forecast eligibility", async () => {
        const bc = barcode();
        const existing = await createRM({
            data: { sku: bc, slug: `forecast-false-${bc.toLowerCase()}`, name: "Forecast Existing", is_others: true },
        });
        mockCacheWithRows([makeRow({ slug: existing.slug, sku: bc, is_others: false })]);
        await processRMImportJob(makeJob("update"));
        expect((await prisma.item.findUnique({ where: { id: existing.id } }))?.is_others).toBe(false);
    });

    test("skip mode leaves existing forecast eligibility unchanged", async () => {
        const bc = barcode();
        const existing = await createRM({
            data: { sku: bc, slug: `forecast-skip-${bc.toLowerCase()}`, name: "Forecast Existing", is_others: true },
        });
        mockCacheWithRows([makeRow({ slug: existing.slug, sku: bc, is_others: false })]);
        await processRMImportJob(makeJob("skip"));
        expect((await prisma.item.findUnique({ where: { id: existing.id } }))?.is_others).toBe(true);
    });

    test("new row persists z_value into a RawMaterialForecastParam row", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ sku: bc, z_value: 1.8 })]);
        await processRMImportJob(makeJob("update"));
        const rm = await prisma.item.findUniqueOrThrow({ where: { sku: bc } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        expect(Number(param?.z_value)).toBe(1.8);
    });

    test("blank z_value on a create writes the default RawMaterialForecastParam row (matches single-record create())", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ sku: bc, z_value: undefined })]);
        await processRMImportJob(makeJob("update"));
        const rm = await prisma.item.findUniqueOrThrow({ where: { sku: bc } });
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: rm.id } });
        // Item master: a new RM role gets its parameter row with the default z value, as RM create and the role endpoint do (T4, T5).
        expect(param?.z_value?.toNumber()).toBe(1.65);
    });

    test("blank z_value on an update preserves the existing override", async () => {
        const bc = barcode();
        const existing = await createRM({
            data: { sku: bc, slug: `zvalue-${bc.toLowerCase()}`, name: "ZValue Existing" },
        });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: existing.id, z_value: 2.1 } });
        mockCacheWithRows([makeRow({ slug: existing.slug, sku: bc, z_value: undefined })]);
        await processRMImportJob(makeJob("update"));
        const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: existing.id } });
        expect(Number(param?.z_value)).toBe(2.1);
    });

    test("explicit z_value on an update overwrites the existing override", async () => {
        const bc = barcode();
        const existing = await createRM({
            data: { sku: bc, slug: `zvalue-ow-${bc.toLowerCase()}`, name: "ZValue Overwrite" },
        });
        await prisma.rawMaterialForecastParam.create({ data: { rm_id: existing.id, z_value: 2.1 } });
        mockCacheWithRows([makeRow({ slug: existing.slug, sku: bc, z_value: 1.5 })]);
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

        mockCacheWithRows([makeRow({ sku: bc, supplier: supCode })]);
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

        mockCacheWithRows([makeRow({ sku: bc, supplier: supCode })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.warnings.some((w) => w.includes(supCode))).toBe(true);
        const sm = await prisma.supplierMaterial.findFirst({
            where: { raw_material: { sku: bc } },
        });
        expect(sm).toBeNull();
        const stillDeleted = await prisma.supplier.findFirst({ where: { code: supCode } });
        expect(stillDeleted?.deleted_at).not.toBeNull();
    });

    test("mode=update: updates existing raw material", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ sku: bc, name: "Original Name" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        mockCacheWithRows([makeRow({ sku: bc, name: "Updated Name" })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const rm = await prisma.item.findUnique({ where: { sku: bc } });
        expect(rm?.name).toBe("Updated Name");
    });

    test("mode=skip: skips existing raw material", async () => {
        const bc = barcode();
        mockCacheWithRows([makeRow({ sku: bc, name: "Original" })]);
        await processRMImportJob(makeJob("update"));

        vi.restoreAllMocks();

        mockCacheWithRows([makeRow({ sku: bc, name: "Should Not Update" })]);
        const result = await processRMImportJob(makeJob("skip"));

        expect(result.skipped).toBe(1);
        expect(result.created).toBe(0);
        const rm = await prisma.item.findUnique({ where: { sku: bc } });
        expect(rm?.name).toBe("Original");
    });

    test("deduplicates barcode: last occurrence wins", async () => {
        const bc = barcode();
        mockCacheWithRows([
            makeRow({ sku: bc, name: "First" }),
            makeRow({ sku: bc, name: "Second" }),
        ]);
        await processRMImportJob(makeJob("update"));

        const rm = await prisma.item.findUnique({ where: { sku: bc } });
        expect(rm?.name).toBe("Second");
    });

    test("restores soft-deleted raw material (mode=update)", async () => {
        const bc = barcode();
        await createRM({
            data: { sku: bc, slug: `test-${bc}`, name: "Deleted RM", deleted_at: new Date() },
        });

        mockCacheWithRows([makeRow({ sku: bc, supplier: null })]);
        const result = await processRMImportJob(makeJob("update"));

        expect(result.restored).toBe(1);
        const rm = await prisma.item.findUnique({ where: { sku: bc } });
        expect(rm?.deleted_at).toBeNull();
    });

    test("is_preferred reset: imported supplier code becomes preferred", async () => {
        const bc = barcode();
        const rm = await createRM({
            data: { sku: bc, slug: `pref-${bc}`, name: "Pref Test" },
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

        mockCacheWithRows([makeRow({ sku: bc, supplier: sup2Code })]);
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
        mockCacheWithRows([makeRow({ sku: bc })]);
        const r1 = await processRMImportJob(makeJob("update"));
        expect(r1.created).toBe(1);

        vi.restoreAllMocks();
        mockCacheWithRows([makeRow({ sku: bc })]);
        const r2 = await processRMImportJob(makeJob("update"));
        expect(r2.updated).toBe(1);
        expect(r2.created).toBe(0);
    });

    test("two-phase: row with slug → updated via Phase U", async () => {
        const bc   = barcode();
        const slug = `test-slug-${bc.toLowerCase()}`;
        await createRM({
            data: { slug, name: "Existing RM", sku: bc },
        });
        const row = makeRow({ slug, sku: bc, name: "Updated Name" });
        mockCacheWithRows([row]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.updated).toBe(1);
        expect(result.created).toBe(0);
        const updated = await prisma.item.findUnique({ where: { slug } });
        expect(updated!.name).toBe("Updated Name");
        expect(updated!.updated_by).toBe("worker-test@example.com");
    });

    test("two-phase: row without slug → inserted/updated via Phase I", async () => {
        const bc  = barcode();
        const row = makeRow({ slug: null, sku: bc });
        mockCacheWithRows([row]);

        const result = await processRMImportJob(makeJob("update"));

        expect(result.created).toBe(1);
        const created = await prisma.item.findUnique({ where: { sku: bc } });
        expect(created!.updated_by).toBe("worker-test@example.com");
    });

    test("mode=skip: slug row skipped, new barcode row created", async () => {
        const bcExisting  = barcode();
        const bcNew       = barcode();
        const slug        = `test-skip-${bcExisting.toLowerCase()}`;
        await createRM({
            data: { slug, name: "Existing", sku: bcExisting },
        });

        const slugRow = makeRow({ slug, sku: bcExisting, name: "Updated Name" });
        const newRow  = makeRow({ slug: null, sku: bcNew });
        mockCacheWithRows([slugRow, newRow]);

        const result = await processRMImportJob(makeJob("skip"));

        expect(result.skipped).toBe(1);
        expect(result.created).toBe(1);
        const unchanged = await prisma.item.findUnique({ where: { slug } });
        expect(unchanged!.name).toBe("Existing"); // not "Updated Name"
    });
});
