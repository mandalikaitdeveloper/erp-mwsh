import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Job } from "bullmq";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { ImportCacheService } from "../../lib/utils/import.cache.js";
import * as SupplierService from "../../modules/application/suppliers/supplier.service.js";
import * as FragranceService from "../../modules/application/suppliers/fragrance/fragrance.service.js";
import { processSupplierImportJob } from "../../modules/application/suppliers/import/queue/supplier-import.worker.js";
import { processSupplierFragranceImportJob } from "../../modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.js";
import type { SupplierImportJobPayload, SupplierImportPreviewRow } from "../../modules/application/suppliers/import/import.schema.js";
import { runBehindSupplierCategoryLock } from "./supplier-category-lock.fixture.js";

// BR18: every writer of Supplier.source, is_fragrance, or deleted_at takes SUPPLIER_CATEGORY
// exclusive as the first statement of its transaction, before any row lock.

const actor = "category-lock@test.local";
const runId = randomUUID().slice(0, 8);
const prefix = `catlock-${runId}`;
let sequence = 0;
// Supplier.code is VarChar(15).
const codeOf = (slug: string): string => `CL${runId}${slug.slice(prefix.length + 1)}`.toUpperCase();

async function seedSupplier(isFragrance: boolean, deleted = false): Promise<{ id: number; slug: string }> {
    sequence += 1;
    return prisma.supplier.create({
        data: {
            code: codeOf(`${prefix}-${sequence}`), slug: `${prefix}-${sequence}`, name: `${prefix} supplier ${sequence}`,
            source: "LOCAL", is_fragrance: isFragrance, deleted_at: deleted ? new Date() : null,
        },
        select: { id: true, slug: true },
    });
}

function importJob(): Job<SupplierImportJobPayload> {
    return { data: { import_id: randomUUID(), mode: "update", actorEmail: actor }, updateProgress: async () => {} } as unknown as Job<SupplierImportJobPayload>; // reason: BullMQ Job partial
}

function mockImportCache(rows: SupplierImportPreviewRow[]): void {
    spyOn(ImportCacheService, "get").mockResolvedValueOnce({ rows, total: rows.length, valid: rows.length, invalid: 0 });
    spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(undefined);
    spyOn(ImportCacheService, "remove").mockResolvedValueOnce(undefined);
    spyOn(redisClient, "del").mockResolvedValueOnce(1);
}

const importRow = (slug: string): SupplierImportPreviewRow => ({
    slug, code: codeOf(slug), name: `${slug} imported`, country: null, phone: null,
    currency: "IDR", source: "IMPORT", addresses: null, errors: [], warnings: [],
});

async function cleanup(): Promise<void> {
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: prefix } } });
}

beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("SUPPLIER_CATEGORY in the general supplier writers", () => {
    test("update waits for the lock before it touches the supplier row", async () => {
        const supplier = await seedSupplier(false);

        const { rowLocksWhileWaiting, result } = await runBehindSupplierCategoryLock(() => SupplierService.update(supplier.slug, { source: "IMPORT" }, actor));

        expect(rowLocksWhileWaiting).toBe(0);
        expect(result.source).toBe("IMPORT");
    });

    test("soft delete waits for the lock first", async () => {
        const supplier = await seedSupplier(false);

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => SupplierService.softDelete(supplier.slug, actor));

        expect(rowLocksWhileWaiting).toBe(0);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).deleted_at).not.toBeNull();
    });

    test("restore waits for the lock first", async () => {
        const supplier = await seedSupplier(false, true);

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => SupplierService.restore(supplier.slug, actor));

        expect(rowLocksWhileWaiting).toBe(0);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).deleted_at).toBeNull();
    });

    test("clean trash waits for the lock first", async () => {
        const supplier = await seedSupplier(false, true);

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => SupplierService.cleanTrash(actor));

        expect(rowLocksWhileWaiting).toBe(0);
        expect(await prisma.supplier.findUnique({ where: { id: supplier.id } })).toBeNull();
    });
});

describe("SUPPLIER_CATEGORY in the fragrance supplier writers", () => {
    test("update waits for the lock first", async () => {
        const supplier = await seedSupplier(true);

        const { rowLocksWhileWaiting, result } = await runBehindSupplierCategoryLock(() => FragranceService.update(supplier.slug, { source: "IMPORT" }, actor));

        expect(rowLocksWhileWaiting).toBe(0);
        expect(result.source).toBe("IMPORT");
    });

    test("soft delete waits for the lock first", async () => {
        const supplier = await seedSupplier(true);

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => FragranceService.softDelete(supplier.slug, actor));

        expect(rowLocksWhileWaiting).toBe(0);
    });

    test("restore waits for the lock first", async () => {
        const supplier = await seedSupplier(true, true);

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => FragranceService.restore(supplier.slug, actor));

        expect(rowLocksWhileWaiting).toBe(0);
    });

    test("clean trash waits for the lock first", async () => {
        await seedSupplier(true, true);

        const { rowLocksWhileWaiting, result } = await runBehindSupplierCategoryLock(() => FragranceService.cleanTrash(actor));

        expect(rowLocksWhileWaiting).toBe(0);
        expect(result.deleted).toBeGreaterThanOrEqual(1);
    });
});

describe("SUPPLIER_CATEGORY in the supplier import workers", () => {
    test("a general import chunk that changes source waits for the lock first", async () => {
        const supplier = await seedSupplier(false);
        mockImportCache([importRow(supplier.slug)]);

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => processSupplierImportJob(importJob()));

        expect(rowLocksWhileWaiting).toBe(0);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).source).toBe("IMPORT");
    });

    test("a fragrance import chunk waits for the lock first", async () => {
        const supplier = await seedSupplier(true);
        mockImportCache([importRow(supplier.slug)]);

        const { rowLocksWhileWaiting } = await runBehindSupplierCategoryLock(() => processSupplierFragranceImportJob(importJob()));

        expect(rowLocksWhileWaiting).toBe(0);
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: supplier.id } })).source).toBe("IMPORT");
    });
});
