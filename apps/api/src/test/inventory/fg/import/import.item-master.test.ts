import { describe, expect, test, beforeEach, afterAll, spyOn } from "bun:test";
import type { Job } from "bullmq";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../../config/prisma.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { preview } from "../../../../modules/application/inventory/fg/import/import.service.js";
import { processFGImportJob } from "../../../../modules/application/inventory/fg/import/queue/import.worker.js";
import type { FGImportPreviewRow, FGImportWorkerPayload } from "../../../../modules/application/inventory/fg/import/import.schema.js";
import * as fgSheetQueue from "../../../../modules/application/inventory/fg/sheet/sheet.queue.js";
import * as rmSheetQueue from "../../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg-item.fixture.js";

/*
 * Plan T6: the FG master import on the item master (api.md "Permission matrix" import rows, AB6, AB8,
 * AB10, AB18, IM1b, IM20). The worker locks each matched item and checks each row with the role keys
 * the actor held at execute; a refused row is skipped with its reason and the other rows save.
 */

const PREFIX = "FGIM6-";
const SLUG = "fgim6-";
const ACTOR = "fgim6@test.local";
const FG_KEYS = [PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgDelete];
const ALL_KEYS = [...FG_KEYS, PERMISSIONS.inventory.rmWrite, PERMISSIONS.inventory.rmDelete];

const row = (sku: string, overrides: Partial<FGImportPreviewRow> = {}): FGImportPreviewRow => ({
    sku, name: `${PREFIX}${sku}`, gender: "UNISEX", size: 30, category: null, uom: "PCS",
    distribution_percentage: 0, safety_percentage: 0, is_others: undefined, z_value: null, lead_time: null,
    slug: null, errors: [], warnings: [], ...overrides,
});

const runImport = async (rows: FGImportPreviewRow[], keys: readonly string[]) => {
    const importId = crypto.randomUUID();
    await ImportCacheService.save("fg:import", importId, { rows, total: rows.length, valid: rows.length, invalid: 0 }, ACTOR, 300);
    const data: FGImportWorkerPayload = { import_id: importId, mode: "update", actorEmail: ACTOR, actor_keys: keys as FGImportWorkerPayload["actor_keys"] };
    // reason: processFGImportJob reads data and calls updateProgress only; a full BullMQ Job is not needed.
    return processFGImportJob({ data, updateProgress: async () => undefined } as unknown as Job<FGImportWorkerPayload>);
};

const fgRow = (itemId: string) => prisma.finishGoodDetail.findUnique({ where: { item_id: itemId } });

const cleanup = async () => {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
};

beforeEach(cleanup);
afterAll(cleanup);

describe("FG import on items: role and key checks per row (T6)", () => {
    test("AB6: an FG import row on an RM-only item adds the FG role when the actor holds the write key of both roles", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB6A`, slug: `${SLUG}ab6a`, roles: ["RM"] });

        const result = await runImport([row(item.sku)], ALL_KEYS);

        expect(result.updated).toBe(1);
        expect((await fgRow(item.id))?.removed_at).toBeNull();
        expect(await prisma.finishGoodForecastParam.count({ where: { fg_id: item.id } })).toBe(1);
    });

    test("AB6: without the RM write key the row is skipped with a row error, no FG role is added, and other rows continue", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB6B`, slug: `${SLUG}ab6b`, roles: ["RM"] });

        const result = await runImport([row(item.sku), row(`${PREFIX}NEW6`)], FG_KEYS);

        expect(result.created).toBe(1);
        expect(result.updated).toBe(0);
        expect(result.warnings.some((w) => w.includes(item.sku) && w.includes("izin tulis"))).toBe(true);
        expect(await fgRow(item.id)).toBeNull();
    });

    test("AB8 / IM9: adding the FG role through import is refused while the item has a fractional stock row", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB8`, slug: `${SLUG}ab8`, roles: ["RM"] });
        const warehouse = await prisma.warehouse.create({ data: { slug: `${SLUG}wh`, name: "FGIM6 WH", type: ["RAW_MATERIAL"] } });
        await prisma.itemStock.create({ data: { item_id: item.id, location_id: warehouse.id, stock_condition: "GOOD", period_month: new Date(Date.UTC(2026, 10, 1)), qty: 2.5 } });

        try {
            const result = await runImport([row(item.sku)], ALL_KEYS);

            expect(result.updated).toBe(0);
            expect(result.warnings.some((w) => w.includes(item.sku) && w.includes("desimal"))).toBe(true);
            expect(await fgRow(item.id)).toBeNull();
        } finally {
            await prisma.itemStock.deleteMany({ where: { item_id: item.id } });
            await prisma.warehouse.delete({ where: { id: warehouse.id } });
        }
    });

    test("AB10: reviving a trashed dual-role item needs the delete key of both roles", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB10`, slug: `${SLUG}ab10`, roles: ["FG", "RM"], deleted_at: new Date() });

        const refused = await runImport([row(item.sku)], [...FG_KEYS, PERMISSIONS.inventory.rmWrite]);
        expect(refused.restored).toBe(0);
        expect(refused.warnings.some((w) => w.includes(item.sku) && w.includes("izin hapus"))).toBe(true);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).deleted_at).not.toBeNull();

        const revived = await runImport([row(item.sku)], ALL_KEYS);
        expect(revived.restored).toBe(1);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).deleted_at).toBeNull();
    });

    test("AB18: a row with the SKU of a general item gets a row error and the item keeps no role", async () => {
        const item = await seedItem({ sku: `${PREFIX}AB18`, slug: `${SLUG}ab18`, roles: [] });

        const result = await runImport([row(item.sku)], ALL_KEYS);

        expect(result.created + result.updated).toBe(0);
        expect(result.warnings.some((w) => w.includes(item.sku) && w.includes("Barang Umum"))).toBe(true);
        expect(await fgRow(item.id)).toBeNull();
        expect(await prisma.rawMaterialDetail.count({ where: { item_id: item.id } })).toBe(0);
    });

    test("IM1: a new row whose SKU is reserved by a cleaned item is skipped", async () => {
        await prisma.itemSkuRegistry.create({ data: { sku: `${PREFIX}GONE`, item_id: crypto.randomUUID() } });

        const result = await runImport([row(`${PREFIX}GONE`)], ALL_KEYS);

        expect(result.created).toBe(0);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}GONE` } })).toBe(0);
    });

    test("IM20: an import that touches a dual-role item queues the FG and the RM resync-all", async () => {
        const item = await seedItem({ sku: `${PREFIX}SHEET`, slug: `${SLUG}sheet`, roles: ["FG", "RM"] });
        const fgSpy = spyOn(fgSheetQueue, "enqueueFGSheetResyncAll").mockResolvedValue("queued");
        const rmSpy = spyOn(rmSheetQueue, "enqueueRMSheetResyncAll").mockResolvedValue("queued");
        // Another file of the same run can hold a spy on these exports; count this test's calls only.
        fgSpy.mockClear();
        rmSpy.mockClear();
        try {
            await runImport([row(item.sku)], ALL_KEYS);

            expect(fgSpy).toHaveBeenCalledTimes(1);
            expect(rmSpy).toHaveBeenCalledTimes(1);
        } finally {
            fgSpy.mockRestore();
            rmSpy.mockRestore();
        }
    });
});

describe("FG import preview on items (T6)", () => {
    test("IM1b: the old header CODE is accepted as SKU", async () => {
        const csv = `CODE,NAME,GENDER,SIZE\n${PREFIX}HDR,${PREFIX}Header,UNISEX,30\n`;

        const result = await preview(Buffer.from(csv), ACTOR);

        expect(result.valid).toBe(1);
        expect(result.rows[0]?.sku).toBe(`${PREFIX}HDR`);
    });

    test("AB18: the preview marks the row of a general item as an error", async () => {
        const item = await seedItem({ sku: `${PREFIX}PAB18`, slug: `${SLUG}pab18`, roles: [] });
        const csv = `SKU,NAME,GENDER,SIZE\n${item.sku},${PREFIX}General,UNISEX,30\n`;

        const result = await preview(Buffer.from(csv), ACTOR);

        expect(result.invalid).toBe(1);
        expect(result.rows[0]?.errors.join(" ")).toContain("Barang Umum");
    });
});
