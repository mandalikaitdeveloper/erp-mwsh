import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { ImportCacheService } from "../../lib/utils/import.cache.js";
import * as rmService from "../../modules/application/inventory/rm/rm.service.js";
import * as builderService from "../../modules/application/inventory/fg/builder/builder.service.js";
import { processRMImportJob } from "../../modules/application/inventory/rm/import/queue/rm-import.worker.js";
import { runBehindSupplierCategoryLock } from "../suppliers/supplier-category-lock.fixture.js";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "./fg/fg-item.fixture.js";

// BR18: every writer of SupplierMaterial.is_preferred (and of a new supplier through the RM
// forms) takes SUPPLIER_CATEGORY exclusive as the first statement of its transaction.
// Item master (IM1, IM4): the RM and the FG are items; the item lock comes after the category lock.

const actor = "category-lock@test.local";
const runId = randomUUID().slice(0, 8);
const prefix = `catlock-inv-${runId}`;
const FG_SKU = `CIFG${runId}`;
const itemWhere = { OR: [{ slug: { startsWith: prefix } }, { sku: { startsWith: prefix } }, { sku: FG_SKU }] };

async function seedSupplier(): Promise<{ id: number; slug: string; code: string }> {
    return prisma.supplier.create({
        data: { code: `CI${runId}`.toUpperCase(), slug: `${prefix}-sup`, name: `${prefix} supplier`, source: "LOCAL" },
        select: { id: true, slug: true, code: true },
    });
}

async function seedRawMaterial(): Promise<{ id: string; slug: string }> {
    const unit = await prisma.unit.upsert({ where: { slug: `${prefix}-unit` }, update: {}, create: { name: `${prefix}-UNIT`, slug: `${prefix}-unit` } });
    const item = await seedItem({ sku: `${prefix}-rm`, slug: `${prefix}-rm`, name: `${prefix} material`, roles: ["RM"], unit_id: unit.id });
    return { id: item.id, slug: item.slug };
}

// CODE be-s3 r1 F4: delete only this suite's rows (FK order), not the whole database. Every row it
// writes carries `prefix` or `runId`; shared lookups the builder reuses (unit PCS, size 100) stay.
async function cleanup(): Promise<void> {
    const items = await prisma.item.findMany({ where: itemWhere, select: { id: true } });
    const ids = items.map((item) => item.id);
    // Recipe items point at the RM role with RESTRICT; remove this suite's recipes first.
    await prisma.fGRecipeItem.deleteMany({ where: { OR: [{ rm_id: { in: ids } }, { fg_id: { in: ids } }] } });
    await prisma.fGRecipe.deleteMany({ where: { fg_id: { in: ids } } });
    await deleteItems(itemWhere);
    await deleteItemLeftovers(prefix);
    await deleteItemLeftovers(FG_SKU);
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: prefix } } });
    await prisma.unit.deleteMany({ where: { name: { startsWith: prefix } } });
}

beforeEach(cleanup);
afterAll(cleanup);

describe("SUPPLIER_CATEGORY in the preferred-link writers", () => {
    test("RM update with suppliers waits for the lock before the RM row lock", async () => {
        const supplier = await seedSupplier();
        const rm = await seedRawMaterial();

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => rmService.update(rm.slug, {
            suppliers: [{ supplier_slug: supplier.slug, unit_price: 1000, currency: "IDR", is_preferred: true }],
        }, itemActor(actor)));

        expect(rowLocksWhileWaiting).toBe(0);
        expect((await prisma.supplierMaterial.findFirstOrThrow({ where: { raw_material_id: rm.id } })).is_preferred).toBe(true);
    });

    test("RM create with suppliers waits for the lock first", async () => {
        const supplier = await seedSupplier();

        const { rowLocksWhileWaiting, result } = await runBehindSupplierCategoryLock(() => rmService.create({
            name: `${prefix} created`, unit: `${prefix}-UNIT2`, sku: `${prefix}-created`,
            suppliers: [{ supplier_slug: supplier.slug, unit_price: 1000, currency: "IDR", is_preferred: true }],
        }, itemActor(actor)));

        expect(rowLocksWhileWaiting).toBe(0);
        expect(result.suppliers[0]?.is_preferred).toBe(true);
    });

    test("FG builder with new RM suppliers waits for the lock first", async () => {
        const supplier = await seedSupplier();

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => builderService.create({
            fg: { sku: FG_SKU, name: `${prefix} fg`, size: 100, gender: "UNISEX", status: "ACTIVE", unit: "PCS" },
            recipe: {
                items: [{
                    mode: "NEW",
                    rm: {
                        sku: `${prefix}-brm`, name: `${prefix} builder rm`, unit: `${prefix}-UNIT`,
                        suppliers: [{ supplier_slug: supplier.slug, unit_price: 1000, currency: "IDR", is_preferred: true }],
                    },
                    quantity: 1,
                    use_size_calc: false,
                }],
            },
        }, actor));

        expect(rowLocksWhileWaiting).toBe(0);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id, is_preferred: true } })).toBe(1);
    });

    test("an RM import chunk with a supplier waits for the lock first", async () => {
        const supplier = await seedSupplier();
        const sku = `${prefix}-imp`;
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            rows: [{
                slug: null, sku, name: `${prefix} imported`, category: `${prefix}-cat`, unit: `${prefix}-UNIT`,
                min_buy: 1, min_stock: 1, lead_time: 1, supplier: supplier.code, price: 1000, errors: [], warnings: [], is_others: undefined,
            }],
            total: 1, valid: 1, invalid: 0, createdAt: Date.now(),
        });
        spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(undefined);
        spyOn(ImportCacheService, "remove").mockResolvedValueOnce(undefined);
        spyOn(redisClient, "del").mockResolvedValueOnce(1);
        const job = { data: { import_id: randomUUID(), mode: "update", actorEmail: actor }, updateProgress: async () => {} } as unknown as Parameters<typeof processRMImportJob>[0]; // reason: BullMQ Job partial

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => processRMImportJob(job));

        expect(rowLocksWhileWaiting).toBe(0);
        expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplier.id, is_preferred: true } })).toBe(1);
    });
});
