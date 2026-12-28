import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Client } from "pg";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { legacyRm } from "../../../fixtures/legacy-rows.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { SUPPLIER_CATEGORY, takeDomainLock, takeSharedDomainLock } from "../../../../lib/locks.js";
import * as SupplierService from "../../../../modules/application/suppliers/supplier.service.js";
import { processSupplierImportJob } from "../../../../modules/application/suppliers/import/queue/supplier-import.worker.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { redisClient } from "../../../../config/redis.js";
import { createItem } from "../../../../modules/application/item/item.service.js";
import { approveWorkOrder, approveWorkOrdersBulk, listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { finalizeForecastRmPeriod } from "../../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import { createDraft, replaceDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { submitCompleteDraft } from "../po-gate.fixture.js";
import { ResponsePurchaseRmCandidateBulkApproveSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import type { RequestUser } from "../../../../types/index.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { cleanupUnitFixtures, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { holdSupplierCategoryLock, runBehindSupplierCategoryLock, supplierCategoryWaiters, waitUntil } from "../../../suppliers/supplier-category-lock.fixture.js";

// T10: bulk WO approval (BR2, flow.md → Bulk WO approval). AC1, AC2, AC3, AC13, AB1, AB2, AC37,
// AC41 (bulk side of SUPPLIER_CATEGORY), and the AC20 bulk route rows.

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `rm-bulk-${RUN}-`;
const ACTOR = "bulk-approve@test.local";
const ITEM_SKU_PREFIX = `RMBLK${RUN.toUpperCase()}-`;
// A period no other suite uses, so a finalize here touches only these rows.
const MONTH = 3;
const YEAR = 2031;
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseRmCandidateBulkApproveSchema });

let localSupplierId = 0;
let importSupplierId = 0;
let fragranceSupplierId = 0;

async function cleanup(): Promise<void> {
    await cleanupUnitFixtures();
    // S3b-1: an item Work Order restricts its item (L290); it goes first.
    await prisma.rMWorkOrderChange.deleteMany({ where: { item: { sku: { startsWith: ITEM_SKU_PREFIX } } } });
    await prisma.rMWorkOrder.deleteMany({ where: { item: { sku: { startsWith: ITEM_SKU_PREFIX } } } });
    await prisma.rMForecast.deleteMany({ where: { item: { sku: { startsWith: ITEM_SKU_PREFIX } } } });
    await prisma.itemSupplier.deleteMany({ where: { item: { sku: { startsWith: ITEM_SKU_PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: ITEM_SKU_PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: ITEM_SKU_PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: { startsWith: ITEM_SKU_PREFIX } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await legacyRm.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

// T48: the totals read answers 503 before the release (N9).
useApprovalRelease();
beforeEach(async () => {
    await cleanup();
    const supplier = (key: string, source: "LOCAL" | "IMPORT", isFragrance: boolean) => prisma.supplier.create({
        data: { code: `BLK${key}${RUN}`.slice(0, 15), slug: `${PREFIX}sup-${key}`, name: `Bulk ${key}`, source, currency: source === "IMPORT" ? "USD" : "IDR", is_fragrance: isFragrance },
    });
    localSupplierId = (await supplier("l", "LOCAL", false)).id;
    importSupplierId = (await supplier("i", "IMPORT", false)).id;
    fragranceSupplierId = (await supplier("f", "LOCAL", true)).id;
});
afterEach(cleanup);
afterAll(cleanup);

/** An RM item with one preferred supplier and a WO of the test period; returns the WO with the item id and its unit id. */
async function workOrderFor(key: string, supplierId = localSupplierId, status: "DRAFT" | "APPROVED" = "DRAFT", source: "GENERAL" | "DISCONTINUE" = "GENERAL") {
    const item = await createItem(
      { type: "RM", data: { sku: `${ITEM_SKU_PREFIX}${key}`, name: `Bulk ${key}`, category: `${ITEM_SKU_PREFIX}CAT`, unit: `${ITEM_SKU_PREFIX}UNIT` } },
      ACTOR,
    );
    await prisma.itemSupplier.create({ data: { supplier_id: supplierId, currency: supplierId === importSupplierId ? "USD" : "IDR", item_id: item.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    const created = await prisma.rMWorkOrder.create({
        data: { item_id: item.id, item_type: "RM", month: MONTH, year: YEAR, quantity: 100, status, source, created_by: ACTOR, ...(status === "APPROVED" ? { approved_by: ACTOR, approved_at: new Date() } : {}) },
    });
    // BR25: only a DIAJUKAN unit approves. Each new WO re-signs the unit, so the maker row never goes stale.
    await submitUnitsOf([created.id]);
    const unit = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, select: { unit_id: true } });
    return { ...created, item_id: item.id, unit_id: unit.unit_id };
}
async function forecastFor(itemId: string, status: "DRAFT" | "FINALIZED" = "DRAFT"): Promise<void> {
    await prisma.rMForecast.create({
        data: { item_id: itemId, item_type: "RM", month: MONTH, year: YEAR, status, base_forecast: 10, final_forecast: 10, forecast_for: new Date(Date.UTC(YEAR, MONTH - 1, 1)), generated_in: new Date() },
    });
}
const row = (wo: { id: number; version: number }) => ({ work_order_id: wo.id, expected_version: wo.version });
const bulk = (rows: Array<{ work_order_id: number; expected_version: number }>, category: "LOCAL" | "IMPORT" | "FRAGRANCE" = "LOCAL") =>
    approveWorkOrdersBulk(category, { rows }, system, ACTOR);
const changeCount = (workOrderId: number) => prisma.rMWorkOrderChange.count({ where: { work_order_id: workOrderId, type: "APPROVED" } });

describe("BR2: set-based bulk approval", () => {
    test("AC1: 3 DRAFT WOs of the local category become APPROVED, each with one change row", async () => {
        const wos = [await workOrderFor("a"), await workOrderFor("b"), await workOrderFor("c")];

        const result = await bulk(wos.map(row));

        expect(result).toMatchObject({ approved_count: 3, failed_count: 0 });
        expect(result.results.map((entry) => [entry.work_order_id, entry.status])).toEqual(wos.map((wo) => [wo.id, "APPROVED"]));
        const stored = await prisma.rMWorkOrder.findMany({ where: { id: { in: wos.map((wo) => wo.id) } } });
        expect(stored.every((wo) => wo.status === "APPROVED" && wo.approved_by === ACTOR && wo.version === 2)).toBe(true);
        for (const wo of wos) expect(await changeCount(wo.id)).toBe(1);
        expect(result.results[0]).toMatchObject({ code: null, message: null, work_order: { id: wos[0]!.id, status: "APPROVED", version: 2, quantity: 100 } });
    });

    test("AC2: a stale version fails with STALE_RM_WORK_ORDER and the other row is approved", async () => {
        const fresh = await workOrderFor("a");
        const stale = await workOrderFor("b");

        const result = await bulk([row(fresh), { work_order_id: stale.id, expected_version: stale.version + 1 }]);

        expect(result).toMatchObject({ approved_count: 1, failed_count: 1 });
        expect(result.results[1]).toMatchObject({ work_order_id: stale.id, status: "FAILED", code: "STALE_RM_WORK_ORDER", work_order: null });
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: stale.id } })).status).toBe("DRAFT");
    });

    test("AC3 / AB1: a WO of another category fails as NOT_FOUND with the missing-id message and is not changed", async () => {
        const local = await workOrderFor("a");
        const imported = await workOrderFor("b", importSupplierId);
        const fragrance = await workOrderFor("c", fragranceSupplierId);

        const result = await bulk([row(imported), row(local), row(fragrance), { work_order_id: 2_000_000_000, expected_version: 1 }]);

        const missing = result.results[3];
        expect(missing).toMatchObject({ status: "FAILED", code: "NOT_FOUND" });
        for (const index of [0, 2]) expect(result.results[index]).toMatchObject({ status: "FAILED", code: "NOT_FOUND", message: missing?.message });
        expect(result.results[1]).toMatchObject({ work_order_id: local.id, status: "APPROVED" });
        expect((await prisma.rMWorkOrder.findMany({ where: { id: { in: [imported.id, fragrance.id] } } })).map((wo) => wo.status)).toEqual(["DRAFT", "DRAFT"]);
    });

    test("AC13: one row per code and one valid row", async () => {
        const valid = await workOrderFor("a");
        const deletedRm = await workOrderFor("b");
        await prisma.item.update({ where: { id: deletedRm.item_id }, data: { deleted_at: new Date() } });
        const finalized = await workOrderFor("c");
        await forecastFor(finalized.item_id, "FINALIZED");
        const stale = await workOrderFor("d");
        const approved = await workOrderFor("e", localSupplierId, "APPROVED");

        const result = await bulk([row(valid), row(deletedRm), row(finalized), { work_order_id: stale.id, expected_version: 9 }, row(approved)]);

        expect(result.results.map((entry) => [entry.status, entry.code])).toEqual([
            ["APPROVED", null], ["FAILED", "NOT_FOUND"], ["FAILED", "RM_PERIOD_FINALIZED"], ["FAILED", "STALE_RM_WORK_ORDER"], ["FAILED", "NOT_DRAFT"],
        ]);
        expect(result.results.slice(1).every((entry) => typeof entry.message === "string" && entry.message.length > 0)).toBe(true);
        expect(result).toMatchObject({ approved_count: 1, failed_count: 4 });
    });

    test("an RM whose preferred supplier is deactivated is NOT_FOUND", async () => {
        const wo = await workOrderFor("a");
        await prisma.supplier.update({ where: { id: localSupplierId }, data: { deleted_at: new Date() } });

        const result = await bulk([row(wo)]);

        expect(result.results[0]).toMatchObject({ status: "FAILED", code: "NOT_FOUND" });
    });
});

describe("BR4: an old RM Work Order of the same month", () => {
  test("is not listed, not approved, and not changed; the item Work Order lists and approves", async () => {
    const itemOrder = await workOrderFor("itm");
    // OLD-ROW guard (legacy-rows.ts, BR4): bulk approve answers NOT_FOUND for an old `rm_id` Work Order.
    const rm = await legacyRm.create({ data: { id: `${PREFIX}old`, slug: `${PREFIX}old`, barcode: `${PREFIX}old`, name: "Old RM", is_others: false } });
    const old = await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, month: MONTH, year: YEAR, quantity: 70, created_by: ACTOR } });

    const listed = JSON.stringify(await listCandidates("LOCAL", { month: MONTH, year: YEAR }, system));
    expect(listed).toContain(`"work_order_id":${itemOrder.id}`);
    expect(listed).not.toContain(`"work_order_id":${old.id}`);

    const result = await bulk([row(itemOrder), row(old)]);

    expect(result).toMatchObject({ approved_count: 1, failed_count: 1 });
    expect(result.results.find((entry) => entry.work_order_id === itemOrder.id)).toMatchObject({ status: "APPROVED" });
    expect(result.results.find((entry) => entry.work_order_id === old.id)).toMatchObject({ status: "FAILED", code: "NOT_FOUND" });
    expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ status: "DRAFT", version: 1 });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: old.id } })).toBe(0);
    expect(await changeCount(itemOrder.id)).toBe(1);
  });
});

describe("AC37: races, no deadlock", () => {
    test("two bulk calls with overlapping ids: one APPROVED transition and one change row per WO", async () => {
        const wos = [await workOrderFor("a"), await workOrderFor("b"), await workOrderFor("c")];

        const [first, second] = await Promise.all([bulk(wos.slice(0, 2).map(row)), bulk(wos.slice(1).map(row))]);

        const shared = wos[1]!;
        const outcomes = [first.results.find((entry) => entry.work_order_id === shared.id), second.results.find((entry) => entry.work_order_id === shared.id)];
        expect(outcomes.filter((entry) => entry?.status === "APPROVED")).toHaveLength(1);
        expect(["STALE_RM_WORK_ORDER", "NOT_DRAFT"]).toContain(outcomes.find((entry) => entry?.status === "FAILED")?.code ?? "");
        for (const wo of wos) expect(await changeCount(wo.id)).toBe(1);
    });

    test("single-row approve against bulk on one WO: one approval", async () => {
        const wo = await workOrderFor("a");

        const [single, many] = await Promise.allSettled([
            approveWorkOrder("LOCAL", wo.item_id, { month: MONTH, year: YEAR, work_order_id: wo.id, expected_version: wo.version }, system, ACTOR),
            bulk([row(wo)]),
        ]);

        // Bulk never throws for a row conflict: it returns a FAILED row. A thrown bulk is a defect (deadlock, 500).
        expect(many.status).toBe("fulfilled");
        const bulkRow = many.status === "fulfilled" ? many.value.results[0] : undefined;
        if (single.status === "fulfilled") {
            // Single won; bulk saw the new version or status.
            expect(bulkRow).toMatchObject({ status: "FAILED" });
            expect(["STALE_RM_WORK_ORDER", "NOT_DRAFT"]).toContain(bulkRow?.code ?? "");
        } else {
            // Bulk won; single may fail only with its documented version or status error, never a deadlock.
            expect(bulkRow?.status).toBe("APPROVED");
            expect(single.reason).toMatchObject({ code: expect.stringMatching(/^(STALE_RM_WORK_ORDER|BAD_REQUEST|VALIDATION_ERROR)$/) });
            expect(String((single.reason as { message?: string }).message)).not.toMatch(/deadlock|40P01/i);
        }
        expect(await changeCount(wo.id)).toBe(1);
    });

    test("finalize first, then bulk: RM_PERIOD_FINALIZED and no approval", async () => {
        const wo = await workOrderFor("a");
        // Finalize writes item rows only (BR3); the old RM row keeps its period lock, so the test freezes it directly.
        await forecastFor(wo.item_id, "FINALIZED");

        const result = await bulk([row(wo)]);

        expect(result.results[0]?.code).toBe("RM_PERIOD_FINALIZED");
        expect(await changeCount(wo.id)).toBe(0);
    });

    test("bulk first, then finalize: one approval, and the finalize succeeds", async () => {
        const wo = await workOrderFor("a");
        await forecastFor(wo.item_id);

        await bulk([row(wo)]);
        const finalized = await prisma.rMForecast.updateMany({ where: { item_id: wo.item_id, month: MONTH, year: YEAR }, data: { status: "FINALIZED" } });

        expect(finalized.count).toBeGreaterThanOrEqual(1);
        expect(await changeCount(wo.id)).toBe(1);
    });

    test("bulk and finalize together over two RMs whose forecast ids run opposite to rm_id order: both finish", async () => {
        const first = await workOrderFor("a");
        const second = await workOrderFor("b");
        // Forecast of the higher rm_id gets the lower id.
        await forecastFor(second.item_id);
        await forecastFor(first.item_id);

        const [result] = await Promise.all([bulk([row(second), row(first)]), finalizeForecastRmPeriod(prisma, { month: MONTH, year: YEAR }, ACTOR)]);

        expect(result.results).toHaveLength(2);
        const statuses = new Set(result.results.map((entry) => entry.code));
        expect([...statuses].every((code) => code === null || code === "RM_PERIOD_FINALIZED")).toBe(true);
    });
});

describe("AC41 / BR18: SUPPLIER_CATEGORY, bulk side", () => {
    test("bulk takes the shared lock before any row lock", async () => {
        const wo = await workOrderFor("a");
        const holder = await holdSupplierCategoryLock();
        const pending = bulk([row(wo)]);
        let rowLocks = -1;
        try {
            await waitUntil(async () => {
                const waiters = await supplierCategoryWaiters();
                if (waiters.length === 0) return false;
                rowLocks = Math.max(...waiters.map((entry) => entry.row_locks));
                return true;
            });
        } finally {
            await holder.release();
        }

        expect((await pending).approved_count).toBe(1);
        expect(rowLocks).toBe(0);
    });

    test("a category writer that commits first moves the RM out: the row is NOT_FOUND", async () => {
        const wo = await workOrderFor("a");
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const writer = prisma.$transaction(async (tx) => {
            await takeDomainLock(tx, SUPPLIER_CATEGORY);
            taken();
            await tx.supplier.update({ where: { id: localSupplierId }, data: { source: "IMPORT", currency: "USD" } });
            await released;
        }, { timeout: 30_000 });
        await lockTaken;
        const pending = bulk([row(wo)]);
        await waitUntil(async () => (await supplierCategoryWaiters()).length > 0);
        release();
        await writer;

        expect((await pending).results[0]).toMatchObject({ status: "FAILED", code: "NOT_FOUND" });
    });

    test("bulk first: the WO is approved under LOCAL, and the writer commits after", async () => {
        const wo = await workOrderFor("a");
        const result = await bulk([row(wo)]);
        await prisma.$transaction(async (tx) => {
            await takeDomainLock(tx, SUPPLIER_CATEGORY);
            await tx.supplier.update({ where: { id: localSupplierId }, data: { source: "IMPORT", currency: "USD" } });
        });

        expect(result.results[0]?.status).toBe("APPROVED");
        expect((await prisma.supplier.findUniqueOrThrow({ where: { id: localSupplierId } })).source).toBe("IMPORT");
    });

    test("two bulk calls hold the shared lock together", async () => {
        const first = await workOrderFor("a");
        const second = await workOrderFor("b");

        const [left, right] = await Promise.all([bulk([row(first)]), bulk([row(second)])]);

        expect(left.approved_count + right.approved_count).toBe(2);
    });

    // CODE be-s3 r1 F2: the shared form, proven. A bulk call finishes while another transaction holds
    // SUPPLIER_CATEGORY shared; an exclusive bulk would wait until the holder ends.
    test("bulk runs while another transaction holds SUPPLIER_CATEGORY shared", async () => {
        const wo = await workOrderFor("a");
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
            taken();
            await released;
        }, { timeout: 30_000 });
        await lockTaken;
        try {
            const outcome = await Promise.race([bulk([row(wo)]).then((result) => result.approved_count), Bun.sleep(3_000).then(() => "waited" as const)]);
            expect(outcome).toBe(1);
        } finally {
            release();
            await holder;
        }
    });

    // CODE be-s3 r1 F2: AC41 with the real BR18 writers, in both orders. The writer goes first when it
    // holds the lock before bulk starts; bulk goes first when its transaction holds the lock before the writer.
    // CODE be r2 F2: the supplier import chunk is the fourth BR18 writer kind of AC41.
    const importChunkOfLocalSupplier = (): Promise<unknown> => {
        const slug = `${PREFIX}sup-l`;
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({
            rows: [{ slug, code: `BLKl${RUN}`.slice(0, 15), name: "Bulk l imported", country: null, phone: null, currency: "USD", source: "IMPORT", addresses: null, errors: [], warnings: [] }],
            total: 1, valid: 1, invalid: 0,
        });
        spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(undefined);
        spyOn(ImportCacheService, "remove").mockResolvedValueOnce(undefined);
        spyOn(redisClient, "del").mockResolvedValueOnce(1);
        const job = { data: { import_id: randomUUID(), mode: "update", actorEmail: ACTOR }, updateProgress: async () => {} } as unknown as Parameters<typeof processSupplierImportJob>[0]; // reason: BullMQ Job partial
        return processSupplierImportJob(job);
    };
    // README BR3 / A28: a planning group move that carries a WO of an unfinished legacy unit, an APPROVED WO, or a WO with
    // an allocation answers 409 RECOMMENDATION_LOCKED. The supplier writers move the General WOs of the items that prefer
    // the supplier, so they follow it after they take SUPPLIER_CATEGORY.
    const GROUP_MOVE_HELD_MESSAGE = "Work Order sudah disetujui, dialokasikan ke PO, atau ada di unit lama yang belum selesai. Group planning tidak bisa berubah.";
    type WriterOutcome = { ok: true } | { ok: false; error: unknown };
    type BulkResult = Awaited<ReturnType<typeof bulk>>;
    const settle = (promise: Promise<unknown>): Promise<WriterOutcome> =>
        promise.then(() => ({ ok: true as const }), (error: unknown) => ({ ok: false as const, error }));
    const expectGroupMoveHeld = (outcome: WriterOutcome): void => {
        expect(outcome.ok).toBe(false);
        expect(outcome.ok ? null : outcome.error).toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED", message: GROUP_MOVE_HELD_MESSAGE });
    };
    /** Nothing moved: the supplier is unchanged, and the WO has no move row. */
    const expectNothingMoved = async (wo: { id: number }): Promise<void> => {
        expect(await prisma.supplier.findUniqueOrThrow({ where: { slug: `${PREFIX}sup-l` }, select: { source: true, deleted_at: true } })).toEqual({ source: "LOCAL", deleted_at: null });
        expect(await prisma.recommendationUnitEvent.count({ where: { work_order_id: wo.id } })).toBe(0);
    };
    /** The writer queues for SUPPLIER_CATEGORY first, then bulk (Postgres grants an advisory lock in queue order). */
    const runWriterFirst = async (write: () => Promise<unknown>, wo: { id: number; version: number }): Promise<{ writerOutcome: WriterOutcome; result: BulkResult | null }> => {
        const holder = await holdSupplierCategoryLock();
        // CODE branch w4 F3 (T06): the holder is always released and both calls always awaited, also when a barrier
        // fails, so no writer outlives the test and races the cleanup.
        let writer: Promise<WriterOutcome> = settle(Promise.resolve());
        let pending: Promise<BulkResult> | null = null;
        let barrierError: unknown = null;
        try {
            writer = settle(write());
            await waitUntil(async () => (await supplierCategoryWaiters()).length >= 1);
            pending = bulk([row(wo)]);
            await waitUntil(async () => (await supplierCategoryWaiters()).length >= 2);
        } catch (error) {
            barrierError = error;
        }
        await holder.release();
        const writerOutcome = await writer;
        const result = pending === null ? null : await pending.catch(() => null);
        if (barrierError !== null) throw barrierError;
        return { writerOutcome, result };
    };
    /** Bulk queues for SUPPLIER_CATEGORY first, then the writer. */
    const runBulkFirst = async (write: () => Promise<unknown>, wo: { id: number; version: number }): Promise<{ writerOutcome: WriterOutcome; result: BulkResult | null }> => {
        const holder = await holdSupplierCategoryLock();
        const pending = bulk([row(wo)]);
        let writer: Promise<WriterOutcome> = settle(Promise.resolve());
        let barrierError: unknown = null;
        try {
            await waitUntil(async () => (await supplierCategoryWaiters()).length >= 1);
            writer = settle(write());
            await waitUntil(async () => (await supplierCategoryWaiters()).length >= 2);
        } catch (error) {
            barrierError = error;
        }
        await holder.release();
        const writerOutcome = await writer;
        const result = await pending.catch(() => null);
        if (barrierError !== null) throw barrierError;
        return { writerOutcome, result };
    };
    const writers = {
        "supplier update of source to IMPORT": () => SupplierService.update(`${PREFIX}sup-l`, { source: "IMPORT", currency: "USD" }, ACTOR),
        "supplier deactivation": () => SupplierService.softDelete(`${PREFIX}sup-l`, ACTOR),
        "supplier import chunk that changes source": () => importChunkOfLocalSupplier(),
        // S4-1: the preferred-link change of an item (item supplier write) takes the item row lock, not SUPPLIER_CATEGORY
        // (item-supplier.service.ts, D14); the old RM writer kind of this list retires with the RM candidates (BR4).
    } as const;
    for (const [kind, write] of Object.entries(writers)) {
        // CODE be r2 F2: the writer takes SUPPLIER_CATEGORY exclusive. Held shared (as bulk holds it), the writer must
        // wait; a writer that took it shared would pass straight through.
        test(`${kind} waits while bulk holds SUPPLIER_CATEGORY shared`, async () => {
            const wo = await workOrderFor("a");
            let release!: () => void;
            const released = new Promise<void>((resolve) => { release = resolve; });
            let taken!: () => void;
            const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
            const holder = prisma.$transaction(async (tx) => {
                await takeSharedDomainLock(tx, SUPPLIER_CATEGORY);
                taken();
                await released;
            }, { timeout: 30_000 });
            await lockTaken;
            const before = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${PREFIX}sup-l` }, select: { source: true, deleted_at: true } });
            const preferredBefore = await prisma.itemSupplier.findMany({ where: { item_id: wo.item_id, is_preferred: true }, select: { supplier_id: true } });
            let writer: Promise<unknown> = Promise.resolve();
            try {
                writer = write();
                // CODE be r2/r3 F2: the writer is seen waiting on SUPPLIER_CATEGORY in ExclusiveLock mode while the
                // shared holder is open, and nothing it writes is visible yet. A writer that took the lock shared would
                // never appear as a waiter.
                const waiters = await prisma.$queryRaw<Array<{ mode: string }>>`
                    SELECT mode FROM pg_locks
                    WHERE locktype = 'advisory' AND NOT granted AND classid = 0 AND objid = ${SUPPLIER_CATEGORY}::oid AND objsubid = 1`;
                let seen = waiters;
                for (let attempt = 0; attempt < 150 && seen.length === 0; attempt += 1) {
                    await Bun.sleep(20);
                    seen = await prisma.$queryRaw<Array<{ mode: string }>>`
                        SELECT mode FROM pg_locks
                        WHERE locktype = 'advisory' AND NOT granted AND classid = 0 AND objid = ${SUPPLIER_CATEGORY}::oid AND objsubid = 1`;
                }
                expect(seen.map((row) => row.mode)).toEqual(["ExclusiveLock"]);
                expect(await prisma.supplier.findUniqueOrThrow({ where: { slug: `${PREFIX}sup-l` }, select: { source: true, deleted_at: true } })).toEqual(before);
                expect(await prisma.itemSupplier.findMany({ where: { item_id: wo.item_id, is_preferred: true }, select: { supplier_id: true } })).toEqual(preferredBefore);
            } finally {
                release();
                await holder.catch(() => undefined);
                await writer.catch(() => undefined);
            }
            // A28 / BR3: the writer got the lock after the holder left, read the General WO of an unfinished legacy unit,
            // and refused. It waited first; it refused only after that.
            expectGroupMoveHeld(await settle(writer));
            await expectNothingMoved(wo);
        });

        // A28 / BR3: a General WO of an unfinished legacy unit cannot move. The writer waits in the queue as before; after it
        // gets the lock it answers 409 and nothing moves, so bulk (queued second) still finds the WO under LOCAL.
        test(`writer first (${kind}), General WO of an unfinished legacy unit: 409 RECOMMENDATION_LOCKED, then bulk approves under LOCAL`, async () => {
            const wo = await workOrderFor("a");

            const { writerOutcome, result } = await runWriterFirst(write, wo);

            expectGroupMoveHeld(writerOutcome);
            await expectNothingMoved(wo);
            expect(result?.results[0]).toMatchObject({ status: "APPROVED" });
        });

        // The lock-order proof of AC41 stays whole with a WO that the move does not carry. A Discontinue WO has no planning
        // group move (only General WOs move, A28), so the supplier writer commits, and bulk sees the committed category.
        test(`writer first (${kind}): the row is NOT_FOUND`, async () => {
            const wo = await workOrderFor("a", localSupplierId, "DRAFT", "DISCONTINUE");

            const { writerOutcome, result } = await runWriterFirst(write, wo);

            expect(writerOutcome).toEqual({ ok: true });
            expect(result?.results[0]).toMatchObject({ status: "FAILED", code: "NOT_FOUND" });
        });

        // A28: bulk approved the General WO first, so it is APPROVED when the writer gets the lock. The writer answers 409
        // and the supplier stays: no lost update of the approval.
        test(`bulk first (${kind}), General WO: the WO is approved under LOCAL and the writer answers 409 RECOMMENDATION_LOCKED`, async () => {
            const wo = await workOrderFor("a");

            const { writerOutcome, result } = await runBulkFirst(write, wo);

            expect(result?.results[0]?.status).toBe("APPROVED");
            expectGroupMoveHeld(writerOutcome);
            await expectNothingMoved(wo);
        });

        test(`bulk first (${kind}): the WO is approved under LOCAL and the writer commits after`, async () => {
            const wo = await workOrderFor("a", localSupplierId, "DRAFT", "DISCONTINUE");

            const { writerOutcome, result } = await runBulkFirst(write, wo);

            expect(result?.results[0]?.status).toBe("APPROVED");
            expect(writerOutcome).toEqual({ ok: true });
        });
    }
});

describe("AC43: bulk and PO writers on shared suppliers and RMs, no deadlock", () => {
    const WAREHOUSE = `${PREFIX}wh`;
    let secondSupplierId = 0;
    beforeEach(async () => {
        await prisma.warehouse.create({ data: { slug: WAREHOUSE, name: WAREHOUSE, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
        secondSupplierId = (await prisma.supplier.create({ data: { code: `BLK2${RUN}`.slice(0, 15), slug: `${PREFIX}sup-l2`, name: "Bulk l2", source: "LOCAL", currency: "IDR" } })).id;
    });
    afterEach(async () => {
        const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { slug: { startsWith: PREFIX } } }, select: { id: true } });
        const poIds = pos.map((po) => po.id);
        await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
        await prisma.warehouse.deleteMany({ where: { slug: WAREHOUSE } });
    });
    const manualDraft = (supplierSlug: string, lines: Array<{ item_id: string; unit_id: number }>) => ({
        supplier_slug: supplierSlug, destination_warehouse_slug: WAREHOUSE, po_date: new Date(),
        items: lines.map((line) => ({ item_id: line.item_id, unit_id: line.unit_id, ordered_qty: 5, manual_qty: 5, manual_reason: "Stok", unit_price: 1000, allocations: [] })),
    });
    const isDeadlock = (outcome: PromiseSettledResult<unknown>): boolean =>
        outcome.status === "rejected" && /deadlock|40P01/i.test(String((outcome.reason as { message?: string })?.message ?? outcome.reason));

    test("a bulk call over WOs of two suppliers against a draft create, a replace, and a submit of those suppliers and RMs", async () => {
        const a = await workOrderFor("a");
        const b = await workOrderFor("b", secondSupplierId);
        await prisma.itemSupplier.create({ data: { supplier_id: secondSupplierId, currency: "IDR", item_id: a.item_id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
        await prisma.itemSupplier.create({ data: { supplier_id: localSupplierId, currency: "IDR", item_id: b.item_id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
        const toReplace = await createDraft(manualDraft(`${PREFIX}sup-l2`, [a]) as never, system, undefined, ACTOR);
        const toSubmit = await createDraft(manualDraft(`${PREFIX}sup-l`, [a, b]) as never, system, undefined, ACTOR);

        const outcomes = await Promise.allSettled([
            bulk([row(a), row(b)]),
            createDraft(manualDraft(`${PREFIX}sup-l`, [b, a]) as never, system, undefined, ACTOR),
            replaceDraft(toReplace.slug, { ...manualDraft(`${PREFIX}sup-l2`, [b, a]), expected_version: toReplace.version } as never, system, undefined, ACTOR),
            submitCompleteDraft(toSubmit.slug, { expected_version: toSubmit.version }, system, "submitter@test.local"),
        ]);

        expect(outcomes.filter(isDeadlock)).toEqual([]);
        expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled", "fulfilled", "fulfilled"]);
        expect((await prisma.rMWorkOrder.findMany({ where: { id: { in: [a.id, b.id] } } })).map((wo) => wo.status)).toEqual(["APPROVED", "APPROVED"]);
    });

    test("a submit of supplier B against a draft create and a replace of supplier A that share an RM and a warehouse", async () => {
        const shared = await workOrderFor("a");
        await prisma.itemSupplier.create({ data: { supplier_id: secondSupplierId, currency: "IDR", item_id: shared.item_id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
        const ofB = await createDraft(manualDraft(`${PREFIX}sup-l2`, [shared]) as never, system, undefined, ACTOR);
        const ofA = await createDraft(manualDraft(`${PREFIX}sup-l`, [shared]) as never, system, undefined, ACTOR);

        const outcomes = await Promise.allSettled([
            submitCompleteDraft(ofB.slug, { expected_version: ofB.version }, system, "submitter@test.local"),
            createDraft(manualDraft(`${PREFIX}sup-l`, [shared]) as never, system, undefined, ACTOR),
            replaceDraft(ofA.slug, { ...manualDraft(`${PREFIX}sup-l`, [shared]), expected_version: ofA.version } as never, system, undefined, ACTOR),
        ]);

        expect(outcomes.filter(isDeadlock)).toEqual([]);
        expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled", "fulfilled"]);
    });

    // The fix of the create–replace deadlock (lockDraftResources locks only the draft's own supplier) keeps
    // the other suppliers' category stable through SUPPLIER_CATEGORY shared, taken before any row lock.
    test("draft create and draft replace take SUPPLIER_CATEGORY shared before any row lock", async () => {
        const shared = await workOrderFor("a");
        // Same master price as the line, so the create of supplier l2 needs no override reason.
        await prisma.itemSupplier.create({ data: { supplier_id: secondSupplierId, currency: "IDR", item_id: shared.item_id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
        const draft = await createDraft(manualDraft(`${PREFIX}sup-l`, [shared]) as never, system, undefined, ACTOR);

        const created = await runBehindSupplierCategoryLock(() => createDraft(manualDraft(`${PREFIX}sup-l2`, [shared]) as never, system, undefined, ACTOR));
        const replaced = await runBehindSupplierCategoryLock(() => replaceDraft(draft.slug, { ...manualDraft(`${PREFIX}sup-l`, [shared]), expected_version: draft.version } as never, system, undefined, ACTOR));

        expect(created.rowLocksWhileWaiting).toBe(0);
        expect(replaced.rowLocksWhileWaiting).toBe(0);
    });

    // CODE be-s3 r1 F3: a deterministic form of the old cycle. A draft writer must not row-lock a supplier other
    // than its own: before d76404e3, replace of supplier l2 locked supplier l too (it sells the shared RM), so a
    // writer holding supplier l made replace wait while holding l2, the half of the create–replace cycle.
    test("draft replace of one supplier does not wait on another supplier's row that sells the same RM", async () => {
        const shared = await workOrderFor("a");
        await prisma.itemSupplier.create({ data: { supplier_id: secondSupplierId, currency: "IDR", item_id: shared.item_id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
        const draft = await createDraft(manualDraft(`${PREFIX}sup-l2`, [shared]) as never, system, undefined, ACTOR);
        const holder = new Client({ connectionString: process.env.DATABASE_URL });
        await holder.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT id FROM suppliers WHERE id = $1 FOR UPDATE", [localSupplierId]);

            const replaced = await Promise.race([
                replaceDraft(draft.slug, { ...manualDraft(`${PREFIX}sup-l2`, [shared]), expected_version: draft.version } as never, system, undefined, ACTOR).then(() => "done" as const),
                Bun.sleep(3_000).then(() => "waited" as const),
            ]);

            expect(replaced).toBe("done");
        } finally {
            await holder.query("ROLLBACK");
            await holder.end();
        }
    });
});

describe("AC20 / AB2: bulk routes", () => {
    const paths = {
        FRAGRANCE: { path: "/api/app/purchase/po/candidates/fragrance/work-order/approve-bulk", perm: "purchase:po:fragrance:candidate-approve", supplier: () => fragranceSupplierId },
        LOCAL: { path: "/api/app/purchase/po/candidates/general/local/work-order/approve-bulk", perm: "purchase:po:local:candidate-approve", supplier: () => localSupplierId },
        IMPORT: { path: "/api/app/purchase/po/candidates/general/import/work-order/approve-bulk", perm: "purchase:po:import:candidate-approve", supplier: () => importSupplierId },
    } as const;
    const tokens: Record<string, string> = {};
    beforeAll(async () => {
        for (const [category, entry] of Object.entries(paths)) {
            tokens[category] = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [entry.perm], is_system: false, email: ACTOR });
        }
        tokens.none = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: ACTOR });
    });
    const post = (path: string, token: string | null, body: unknown) => app.request(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
    });

    for (const category of ["FRAGRANCE", "LOCAL", "IMPORT"] as const) {
        test(`${category}: 401, 403, 200 with results, and one activity log entry`, async () => {
            const entry = paths[category];
            const wo = await workOrderFor(category.toLowerCase(), entry.supplier());
            const body = { rows: [row(wo)] };
            expect((await post(entry.path, null, body)).status).toBe(401);
            expect((await post(entry.path, tokens.none!, body)).status).toBe(403);

            const res = await post(entry.path, tokens[category]!, body);

            expect(res.status).toBe(200);
            expect(envelope.parse(await res.json()).data).toMatchObject({ approved_count: 1, failed_count: 0 });
            expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(1);
        });
    }

    test("200 when every row failed", async () => {
        const res = await post(paths.LOCAL.path, tokens.LOCAL!, { rows: [{ work_order_id: 2_000_000_000, expected_version: 1 }] });
        expect(res.status).toBe(200);
        expect(envelope.parse(await res.json()).data).toMatchObject({ approved_count: 0, failed_count: 1 });
    });

    test("AB2: 101 rows, an empty list, and a duplicate id are 400", async () => {
        const many = Array.from({ length: 101 }, (_, index) => ({ work_order_id: index + 1, expected_version: 1 }));
        for (const rows of [many, [], [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 1, expected_version: 2 }]]) {
            expect((await post(paths.LOCAL.path, tokens.LOCAL!, { rows })).status).toBe(400);
        }
    });
});
