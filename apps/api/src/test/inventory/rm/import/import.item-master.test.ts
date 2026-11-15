import { describe, expect, test, beforeEach, afterAll } from "bun:test";
import type { Job } from "bullmq";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { preview } from "../../../../modules/application/inventory/rm/import/import.service.js";
import { processRMImportJob } from "../../../../modules/application/inventory/rm/import/queue/rm-import.worker.js";
import type { RMImportPreviewRow, RMImportWorkerPayload } from "../../../../modules/application/inventory/rm/import/import.schema.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../../fg/fg-item.fixture.js";

/*
 * Plan T6: the RM master import on the item master (api.md "Permission matrix" import rows, AB6, AB10,
 * AB18, IM1a, IM1b). A refused row is skipped with its reason; the other rows save.
 */

const PREFIX = "RMIM6-";
const SLUG = "rmim6-";
const ACTOR = "rmim6@test.local";
const RM_KEYS = [PERMISSIONS.inventory.rmWrite, PERMISSIONS.inventory.rmDelete, PERMISSIONS.supplier.fragranceRead];
const ALL_KEYS = [...RM_KEYS, PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgDelete];

const row = (sku: string, overrides: Partial<RMImportPreviewRow> = {}): RMImportPreviewRow => ({
    slug: null, sku, name: `${PREFIX}${sku}`, category: `${PREFIX}Cat`, unit: "PCS", min_buy: 0, min_stock: 5,
    lead_time: 0, supplier: null, price: 0, is_others: undefined, z_value: undefined, errors: [], warnings: [], ...overrides,
});

const runImport = async (rows: RMImportPreviewRow[], keys: readonly string[]) => {
    const importId = crypto.randomUUID();
    await ImportCacheService.save("rm:import", importId, { rows, total: rows.length, valid: rows.length, invalid: 0 }, ACTOR, 300);
    const data: RMImportWorkerPayload = { import_id: importId, mode: "update", actorEmail: ACTOR, actor_keys: keys as RMImportWorkerPayload["actor_keys"] };
    // reason: processRMImportJob reads data and calls updateProgress only; a full BullMQ Job is not needed.
    return processRMImportJob({ data, updateProgress: async () => undefined } as unknown as Job<RMImportWorkerPayload>);
};

const rmRow = (itemId: string) => prisma.rawMaterialDetail.findUnique({ where: { item_id: itemId } });

const cleanup = async () => {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
    await prisma.itemCategory.deleteMany({ where: { name: `${PREFIX}Cat` } });
};

beforeEach(cleanup);
afterAll(cleanup);

describe("RM import on items: role and key checks per row (T6)", () => {
    test("creates an item with the RM role, its registry row, and its forecast parameter", async () => {
        const result = await runImport([row(`${PREFIX}NEW`)], RM_KEYS);

        const item = await prisma.item.findUniqueOrThrow({ where: { sku: `${PREFIX}NEW` }, include: { rm_detail: true } });
        expect(result.created).toBe(1);
        expect(item.rm_detail?.min_stock?.toNumber()).toBe(5);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: item.sku } })).toBe(1);
        expect(await prisma.rawMaterialForecastParam.count({ where: { rm_id: item.id } })).toBe(1);
    });

    test("AB6: an RM import row on an FG-only item adds the RM role when the actor holds the write key of both roles", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB6A`, slug: `${SLUG}ab6a`, roles: ["FG"] });

        const result = await runImport([row(item.sku)], ALL_KEYS);

        expect(result.updated).toBe(1);
        expect((await rmRow(item.id))?.removed_at).toBeNull();
    });

    test("AB6: without the FG write key the row is skipped and no RM role is added", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB6B`, slug: `${SLUG}ab6b`, roles: ["FG"] });

        const result = await runImport([row(item.sku)], RM_KEYS);

        expect(result.updated).toBe(0);
        expect(result.warnings.some((w) => w.includes(item.sku) && w.includes("izin tulis"))).toBe(true);
        expect(await rmRow(item.id)).toBeNull();
    });

    test("AB10: an RM deleter cannot revive a trashed dual-role item through import", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB10`, slug: `${SLUG}ab10`, roles: ["FG", "RM"], deleted_at: new Date() });

        const result = await runImport([row(item.sku)], [...RM_KEYS, PERMISSIONS.inventory.fgWrite]);

        expect(result.restored).toBe(0);
        expect(result.warnings.some((w) => w.includes(item.sku) && w.includes("izin hapus"))).toBe(true);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).deleted_at).not.toBeNull();
    });

    test("AB18: a row with the SKU of a general item gets a row error and the item keeps no role", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB18`, slug: `${SLUG}ab18`, roles: [] });

        const result = await runImport([row(item.sku)], ALL_KEYS);

        expect(result.created + result.updated).toBe(0);
        expect(result.warnings.some((w) => w.includes(item.sku) && w.includes("Barang Umum"))).toBe(true);
        expect(await rmRow(item.id)).toBeNull();
        expect(await prisma.finishGoodDetail.count({ where: { item_id: item.id } })).toBe(0);
    });

    test("IM1a: a slug row cannot change the SKU of an item that has an FG role row", async () => {
        const item = await seedItem({ sku: `${PREFIX}LOCK`, slug: `${SLUG}lock`, roles: ["FG", "RM"] });

        const result = await runImport([row(`${PREFIX}LOCK2`, { slug: item.slug })], ALL_KEYS);

        expect(result.updated).toBe(0);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).sku).toBe(item.sku);
    });

    test("IM1: a slug row of an RM-only item changes the SKU and reserves the new SKU", async () => {
        const item = await seedItem({ sku: `${PREFIX}OLD`, slug: `${SLUG}old`, roles: ["RM"] });

        const result = await runImport([row(`${PREFIX}NEWSKU`, { slug: item.slug })], RM_KEYS);

        expect(result.updated).toBe(1);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).sku).toBe(`${PREFIX}NEWSKU`);
        expect(await prisma.itemSkuRegistry.count({ where: { sku: { in: [`${PREFIX}OLD`, `${PREFIX}NEWSKU`] } } })).toBe(2);
    });
});

describe("RM import preview on items (T6)", () => {
    test("IM1b: the old header BARCODE is accepted as SKU", async () => {
        const csv = `BARCODE,MATERIAL NAME,CATEGORY,UOM\n${PREFIX}HDR,${PREFIX}Header,${PREFIX}Cat,PCS\n`;

        const result = await preview(Buffer.from(csv), ACTOR);

        expect(result.valid).toBe(1);
        expect(result.rows[0]?.sku).toBe(`${PREFIX}HDR`);
    });

    test("AB18: the preview marks the row of a general item as an error", async () => {
        const item = await seedItem({ sku: `${PREFIX}PAB18`, slug: `${SLUG}pab18`, roles: [] });
        const csv = `SKU,MATERIAL NAME,CATEGORY,UOM\n${item.sku},${PREFIX}General,${PREFIX}Cat,PCS\n`;

        const result = await preview(Buffer.from(csv), ACTOR);

        expect(result.invalid).toBe(1);
        expect(result.rows[0]?.errors.join(" ")).toContain("Barang Umum");
    });
});
