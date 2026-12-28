import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Job } from "bullmq";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { ImportCacheService } from "../../lib/utils/import.cache.js";
import { computeRecommendationState, lockUnits } from "../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { saveWorkOrder } from "../../modules/application/forecast/rm/rm-forecast.service.js";
import * as FragranceService from "../../modules/application/suppliers/fragrance/fragrance.service.js";
import type { SupplierImportJobPayload, SupplierImportPreviewRow } from "../../modules/application/suppliers/import/import.schema.js";
import { processSupplierImportJob } from "../../modules/application/suppliers/import/queue/supplier-import.worker.js";
import * as SupplierService from "../../modules/application/suppliers/supplier.service.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { markLegacyUnits, setRecommendationStage } from "../fixtures/recommendation-units.js";
import { REVISION_ALLOCATION_QTY, cancelPoOfLine, cleanupRecommendationFlow } from "../forecast/sign-off/recommendation-flow.fixtures.js";
import { OTHER_MONTH, PERIOD, createItemRm, createWorkOrder } from "../forecast/sign-off/sign-off.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../purchase/po/candidates/prodev-source.fixture.js";

// Supplier writers and the planning group move (recommendation approval T26: BR3, BR14b, A14, A28, AB15, AC40e, AC40f, AC48,
// PD1, PE3): a `source` change, a delete, and a restore of the main and the Fragrance supplier service, and the supplier import,
// follow the unit stage of every item that prefers the supplier. The unit locks come before the supplier and item rows.
const ACTOR = "supplier.group.move@wosg.test";
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };
const SET_CHANGED = { statusCode: 409, code: "RECOMMENDATION_LOCK_SET_CHANGED" };

type Group = "FFO" | "FP_LOCAL" | "FP_IMPORT" | "TESTER";
const unitOf = (group: Group, period: { month: number; year: number } = PERIOD): SignOffUnit => ({ scope: "RM_GROUP", group, ...period });
const FFO = unitOf("FFO");
const LOCAL = unitOf("FP_LOCAL");
const IMPORT = unitOf("FP_IMPORT");

async function cleanup() {
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await cleanupRecommendationFlow();
}
beforeEach(cleanup);
afterEach(() => { mock.restore(); });
afterAll(cleanup);

let counter = 0;
const nextKey = () => { counter += 1; return `${counter}`; };

type Kind = "FFO" | "FP_LOCAL" | "FP_IMPORT";

/** An RM item whose preferred supplier S has the kind, with a WO in each period. S is returned with the item. */
async function seedSupplierItem(kind: Kind, quantity = 10, periods: Array<{ month: number; year: number }> = [PERIOD]) {
    const rm = await createItemRm(`SG${nextKey()}`, kind);
    const orders = [];
    for (const period of periods) orders.push(await createWorkOrder(rm.id, quantity, { period }));
    const supplier = await prisma.itemSupplier
        .findFirstOrThrow({ where: { item_id: rm.id, is_preferred: true }, select: { supplier: { select: { id: true, slug: true, code: true, name: true } } } })
        .then((row) => row.supplier);
    return { rm, orders, wo: orders[0]!, supplier };
}
/** A second item that prefers the same supplier, with a WO in each period. */
async function addItemOfSupplier(supplierId: number, quantity = 10, periods: Array<{ month: number; year: number }> = [PERIOD]) {
    const rm = await createItemRm(`SG${nextKey()}`, "NONE");
    await prisma.itemSupplier.create({ data: { item_id: rm.id, supplier_id: supplierId, unit_price: 1, currency: "IDR", is_preferred: true } });
    const orders = [];
    for (const period of periods) orders.push(await createWorkOrder(rm.id, quantity, { period }));
    return { rm, orders, wo: orders[0]! };
}
/** An item of the kind with a WO of 5: the unit has a positive WO, so a stage fixture can submit it. */
async function occupy(kind: Kind, period = PERIOD) {
    const rm = await createItemRm(`SG${nextKey()}`, kind);
    await createWorkOrder(rm.id, 5, { period });
}

/** REVISION_REQUIRED needs an allocation: an occupant WO of the unit holds a fully cancelled one. The moving WO has none. */
async function reviseUnit(kind: Kind, period = PERIOD) {
    const occupant = await createItemRm(`SG${nextKey()}`, kind);
    const wo = await createWorkOrder(occupant.id, 10, { period });
    const poSupplier = await createSupplier(`rv${nextKey()}`, "LOCAL");
    const { item: line } = await createPoLine({ key: `rv${nextKey()}`, supplierId: poSupplier.id, currency: "IDR", itemId: occupant.id, allocations: [], orderedQty: REVISION_ALLOCATION_QTY });
    await cancelPoOfLine(line.id, REVISION_ALLOCATION_QTY);
    await setRecommendationStage(unitOf(kind, period), "REVISION_REQUIRED", {
        allocations: [{ workOrderId: wo.id, poItemId: line.id, allocatedQty: REVISION_ALLOCATION_QTY, cancelledQty: REVISION_ALLOCATION_QTY }],
    });
}

const contentIds = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).workOrderIds;
const movedEvents = (workOrderIds: number[]) => prisma.recommendationUnitEvent.findMany({
    where: { work_order_id: { in: workOrderIds } }, orderBy: [{ work_order_id: "asc" }, { event_type: "asc" }],
});
const supplierRow = (id: number) => prisma.supplier.findUniqueOrThrow({ where: { id } });
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ value }), (error: unknown) => ({ error }));

type Service = "main" | "fragrance";
const SERVICES: Record<Service, { update: typeof SupplierService.update; softDelete: typeof SupplierService.softDelete; restore: typeof SupplierService.restore }> = {
    main: SupplierService,
    fragrance: FragranceService as unknown as typeof SupplierService, // reason: the fragrance service has the same call shape
};

describe("AC40e: the source change of the main supplier service", () => {
    const toImport = (supplier: { slug: string }) => SupplierService.update(supplier.slug, { source: "IMPORT" }, ACTOR);

    const cases: Array<[string, "origin" | "destination", "WAITING_APPROVAL" | "APPROVED"]> = [
        ["the origin unit is WAITING_APPROVAL", "origin", "WAITING_APPROVAL"],
        ["the destination unit is WAITING_APPROVAL", "destination", "WAITING_APPROVAL"],
        ["the destination unit is APPROVED", "destination", "APPROVED"],
    ];
    for (const [label, side, stage] of cases) {
        test(`${label}: 409 RECOMMENDATION_LOCKED, the supplier stays unchanged, and nothing moves`, async () => {
            const { wo, supplier } = await seedSupplierItem("FP_LOCAL");
            if (side === "origin") await setRecommendationStage(LOCAL, stage);
            else {
                await occupy("FP_IMPORT");
                await setRecommendationStage(IMPORT, stage);
            }

            await expect(toImport(supplier)).rejects.toMatchObject(LOCKED);

            expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
            expect(await contentIds(LOCAL)).toContain(wo.id);
            expect(await movedEvents([wo.id])).toEqual([]);
        });
    }

    test("a unit of any month that holds a WO of an item of S and is locked refuses the change", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL", 10, [PERIOD, OTHER_MONTH]);
        await setRecommendationStage(unitOf("FP_LOCAL", OTHER_MONTH), "WAITING_APPROVAL");

        await expect(toImport(supplier)).rejects.toMatchObject(LOCKED);
        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
    });

    test("S is preferred by two items: both move, and one locked destination refuses the whole change", async () => {
        const first = await seedSupplierItem("FP_LOCAL");
        const second = await addItemOfSupplier(first.supplier.id, 7, [OTHER_MONTH]);
        await occupy("FP_IMPORT", OTHER_MONTH);
        await setRecommendationStage(unitOf("FP_IMPORT", OTHER_MONTH), "WAITING_APPROVAL");

        await expect(toImport(first.supplier)).rejects.toMatchObject(LOCKED);
        expect(await contentIds(LOCAL)).toContain(first.wo.id);
        expect((await supplierRow(first.supplier.id)).source).toBe("LOCAL");
        expect(await contentIds(unitOf("FP_LOCAL", OTHER_MONTH))).toContain(second.wo.id);
    });

    test("with all affected units DRAFT the change works, the WOs of every item move, and each move writes WO_MOVED_OUT and WO_MOVED_IN with the unit identity (AC48)", async () => {
        const first = await seedSupplierItem("FP_LOCAL", 10, [PERIOD, OTHER_MONTH]);
        const second = await addItemOfSupplier(first.supplier.id, 7);

        await toImport(first.supplier);

        expect((await supplierRow(first.supplier.id)).source).toBe("IMPORT");
        expect(await contentIds(IMPORT)).toEqual(expect.arrayContaining([first.orders[0]!.id, second.wo.id]));
        expect(await contentIds(unitOf("FP_IMPORT", OTHER_MONTH))).toContain(first.orders[1]!.id);
        expect(await contentIds(LOCAL)).not.toContain(first.orders[0]!.id);
        const events = await movedEvents([...first.orders.map((order) => order.id), second.wo.id]);
        expect(events).toHaveLength(6);
        for (const order of [...first.orders, second.wo]) {
            const own = events.filter((event) => event.work_order_id === order.id);
            expect(own.find((event) => event.event_type === "WO_MOVED_OUT")).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_LOCAL", month: order.month, year: order.year, actor_email: ACTOR });
            expect(own.find((event) => event.event_type === "WO_MOVED_IN")).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_IMPORT", month: order.month, year: order.year, actor_email: ACTOR });
        }
    });

    test("a REVISION_REQUIRED origin and destination: the change works", async () => {
        const { wo, supplier } = await seedSupplierItem("FP_LOCAL");
        await reviseUnit("FP_LOCAL");
        await reviseUnit("FP_IMPORT");

        await toImport(supplier);

        expect(await contentIds(IMPORT)).toContain(wo.id);
    });

    test("a CONFIRMED_EMPTY destination ends its confirmation for a moved WO above 0 (EMPTY_ENDED, BR14b)", async () => {
        const { wo, supplier } = await seedSupplierItem("FP_LOCAL", 10);
        const { approver } = await setRecommendationStage(IMPORT, "CONFIRMED_EMPTY");

        await toImport(supplier);

        expect(await contentIds(IMPORT)).toContain(wo.id);
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
        expect((await computeRecommendationState(prisma, IMPORT)).approvalStage).toBe("DRAFT");
    });

    test("a CONFIRMED_EMPTY destination keeps its confirmation for a moved WO of quantity 0", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL", 0);
        const { approver } = await setRecommendationStage(IMPORT, "CONFIRMED_EMPTY");

        await toImport(supplier);

        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).ended_at).toBeNull();
        expect((await computeRecommendationState(prisma, IMPORT)).approvalStage).toBe("CONFIRMED_EMPTY");
    });

    test("A28: a WO of an unfinished legacy unit, an APPROVED WO, or a WO with an allocation refuses the change with 409 RECOMMENDATION_LOCKED", async () => {
        const legacy = await seedSupplierItem("FP_LOCAL");
        await markLegacyUnits([LOCAL]);
        await expect(toImport(legacy.supplier)).rejects.toMatchObject(LOCKED);
        expect((await supplierRow(legacy.supplier.id)).source).toBe("LOCAL");
        await cleanup();

        const approved = await seedSupplierItem("FP_LOCAL");
        await prisma.rMWorkOrder.update({ where: { id: approved.wo.id }, data: { status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), approved_by_name: "Approver" } });
        await markLegacyUnits([LOCAL]);
        await expect(toImport(approved.supplier)).rejects.toMatchObject(LOCKED);
        await cleanup();

        const allocated = await seedSupplierItem("FP_LOCAL");
        const poSupplier = await createSupplier(`sg${nextKey()}`, "LOCAL");
        await createPoLine({ key: `sg${nextKey()}`, supplierId: poSupplier.id, currency: "IDR", itemId: allocated.rm.id, allocations: [{ workOrderId: allocated.wo.id, qty: 10, cancelledQty: 10 }] });
        await expect(toImport(allocated.supplier)).rejects.toMatchObject(LOCKED);
        expect((await supplierRow(allocated.supplier.id)).source).toBe("LOCAL");
        expect(await movedEvents([allocated.wo.id])).toEqual([]);
    });

    test("a change that keeps every group is never refused: a name change while the unit is WAITING_APPROVAL", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL");
        await setRecommendationStage(LOCAL, "WAITING_APPROVAL");

        await SupplierService.update(supplier.slug, { name: "Renamed Supplier" }, ACTOR);

        expect((await supplierRow(supplier.id)).name).toBe("Renamed Supplier");
    });

    test("a source change that keeps the group (the value is the same) is never refused", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL");
        await setRecommendationStage(LOCAL, "APPROVED");

        await SupplierService.update(supplier.slug, { source: "LOCAL" }, ACTOR);

        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
    });

    test("an item of S with no WO moves nothing: the change works while the group units are locked", async () => {
        const { supplier, orders } = await seedSupplierItem("FP_LOCAL");
        await prisma.rMWorkOrder.deleteMany({ where: { id: { in: orders.map((order) => order.id) } } });
        await occupy("FP_LOCAL");
        await setRecommendationStage(LOCAL, "WAITING_APPROVAL");

        await toImport(supplier);

        expect((await supplierRow(supplier.id)).source).toBe("IMPORT");
    });
});

describe("AC40e: delete and restore of the main and the Fragrance supplier", () => {
    /** The supplier is the only preferred supplier of an item of the kind; without it the category fallback is FP_IMPORT. */
    const matrix: Array<{ service: Service; kind: Kind; from: Group; fallback: Group }> = [
        { service: "main", kind: "FP_LOCAL", from: "FP_LOCAL", fallback: "FP_IMPORT" },
        { service: "fragrance", kind: "FFO", from: "FFO", fallback: "FP_IMPORT" },
    ];
    for (const { service, kind, from, fallback } of matrix) {
        const api = SERVICES[service];
        const origin = unitOf(from);
        const destination = unitOf(fallback);

        test(`${service}: delete with a WAITING_APPROVAL origin answers 409, the supplier stays live`, async () => {
            const { wo, supplier } = await seedSupplierItem(kind);
            await setRecommendationStage(origin, "WAITING_APPROVAL");

            await expect(api.softDelete(supplier.slug, ACTOR)).rejects.toMatchObject(LOCKED);

            expect((await supplierRow(supplier.id)).deleted_at).toBeNull();
            expect(await contentIds(origin)).toContain(wo.id);
            expect(await movedEvents([wo.id])).toEqual([]);
        });

        test(`${service}: delete with an APPROVED destination (the FP_IMPORT fallback unit) answers 409 and nothing moves`, async () => {
            const { supplier } = await seedSupplierItem(kind);
            await occupy("FP_IMPORT");
            await setRecommendationStage(destination, "APPROVED");

            await expect(api.softDelete(supplier.slug, ACTOR)).rejects.toMatchObject(LOCKED);
            expect((await supplierRow(supplier.id)).deleted_at).toBeNull();
        });

        test(`${service}: delete with DRAFT units works, the WO moves to the fallback group, and the move rows are written`, async () => {
            const { wo, supplier } = await seedSupplierItem(kind);

            await api.softDelete(supplier.slug, ACTOR);

            expect((await supplierRow(supplier.id)).deleted_at).not.toBeNull();
            expect(await contentIds(destination)).toContain(wo.id);
            expect(await contentIds(origin)).not.toContain(wo.id);
            const events = await movedEvents([wo.id]);
            expect(events.find((event) => event.event_type === "WO_MOVED_OUT")).toMatchObject({ planning_group: from, actor_email: ACTOR });
            expect(events.find((event) => event.event_type === "WO_MOVED_IN")).toMatchObject({ planning_group: fallback, actor_email: ACTOR });
        });

        test(`${service}: restore with a WAITING_APPROVAL unit answers 409, the supplier stays in Trash`, async () => {
            const { wo, supplier } = await seedSupplierItem(kind);
            await prisma.supplier.update({ where: { id: supplier.id }, data: { deleted_at: new Date() } });
            await setRecommendationStage(destination, "WAITING_APPROVAL");

            await expect(api.restore(supplier.slug, ACTOR)).rejects.toMatchObject(LOCKED);

            expect((await supplierRow(supplier.id)).deleted_at).not.toBeNull();
            expect(await contentIds(destination)).toContain(wo.id);
            expect(await movedEvents([wo.id])).toEqual([]);
        });

        test(`${service}: restore with DRAFT units works and the WO moves back to ${from}`, async () => {
            const { wo, supplier } = await seedSupplierItem(kind);
            await prisma.supplier.update({ where: { id: supplier.id }, data: { deleted_at: new Date() } });

            await api.restore(supplier.slug, ACTOR);

            expect((await supplierRow(supplier.id)).deleted_at).toBeNull();
            expect(await contentIds(origin)).toContain(wo.id);
            expect((await movedEvents([wo.id])).map((event) => event.event_type).sort()).toEqual(["WO_MOVED_IN", "WO_MOVED_OUT"]);
        });
    }

    test("the Fragrance source change is a no-move case: a Fragrance supplier always gives FFO, so a locked FFO unit does not refuse it", async () => {
        const { supplier } = await seedSupplierItem("FFO");
        await setRecommendationStage(FFO, "APPROVED");

        await FragranceService.update(supplier.slug, { source: "LOCAL" }, ACTOR);

        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
    });

    test("a Fragrance change of name while the unit is WAITING_APPROVAL is never refused", async () => {
        const { supplier } = await seedSupplierItem("FFO");
        await setRecommendationStage(FFO, "WAITING_APPROVAL");

        await FragranceService.update(supplier.slug, { name: "Fragrance Renamed" }, ACTOR);

        expect((await supplierRow(supplier.id)).name).toBe("Fragrance Renamed");
    });

    test("the purge of a trashed supplier changes no group and stays unchanged", async () => {
        const { rm } = await seedSupplierItem("FP_IMPORT");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");
        const lonely = await prisma.supplier.create({ data: { code: `SG-PURGE${nextKey()}`, name: `SG Purge ${nextKey()}`, slug: `sg-purge-${nextKey()}`, source: "LOCAL", deleted_at: new Date() } });

        const result = await SupplierService.cleanTrash(ACTOR);

        expect(result.deleted).toBeGreaterThanOrEqual(1);
        expect(await prisma.supplier.count({ where: { id: lonely.id } })).toBe(0);
        expect(await prisma.item.count({ where: { id: rm.id } })).toBe(1);
    });
});

describe("the unit locks come before the supplier and the item rows", () => {
    test("a source change waits on the held unit lock (pg_locks shows the waiter) and holds no supplier or item row lock yet", async () => {
        const { rm, wo, supplier } = await seedSupplierItem("FP_LOCAL");
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = settle(SupplierService.update(supplier.slug, { source: "IMPORT" }, ACTOR));
        await waitForLockWaiters(1);

        expect(await prisma.$queryRaw`SELECT id FROM suppliers WHERE id = ${supplier.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        expect(await prisma.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await contentIds(IMPORT)).toContain(wo.id);
    });

    test("a change that moves no WO takes no unit lock: it commits while another connection holds the unit", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL");
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));

        const outcome = await Promise.race([
            SupplierService.update(supplier.slug, { name: "Quiet Rename" }, ACTOR).then(() => "saved" as const),
            Bun.sleep(4000).then(() => "blocked" as const),
        ]);
        await hold.release();

        expect(outcome).toBe("saved");
    });
});

describe("AC40f, AB15: the item set and the months are read again after the item lock", () => {
    test("AC40f: a WO of a new month is inserted after the first read and before the locks: 409 RECOMMENDATION_LOCK_SET_CHANGED, nothing changes", async () => {
        const { rm, supplier, orders } = await seedSupplierItem("FP_LOCAL", 10, [PERIOD, OTHER_MONTH]);
        const march = { month: 9, year: PERIOD.year };
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = settle(SupplierService.update(supplier.slug, { source: "IMPORT" }, ACTOR));
        await waitForLockWaiters(1);
        const created = await createWorkOrder(rm.id, 10, { period: march });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
        expect(await movedEvents([...orders.map((order) => order.id), created.id])).toEqual([]);
    });

    test("AC40f: an item that starts to prefer S after the first read: 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL");
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = settle(SupplierService.update(supplier.slug, { source: "IMPORT" }, ACTOR));
        await waitForLockWaiters(1);
        await addItemOfSupplier(supplier.id, 4);
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
    });

    test("a direct update of the source of S after the first read: 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL");
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = settle(SupplierService.update(supplier.slug, { source: "IMPORT" }, ACTOR));
        await waitForLockWaiters(1);
        // A direct row update takes no domain lock, so it commits while the writer waits (the identity race).
        await prisma.supplier.update({ where: { id: supplier.id }, data: { source: "IMPORT" } });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
    });

    test("AB15 order 1: a second connection holds the supplier row; a General save of a new month commits into the old unit; the writer answers 409 RECOMMENDATION_LOCK_SET_CHANGED and no WO moves", async () => {
        const { rm, supplier, orders } = await seedSupplierItem("FP_LOCAL", 10, [PERIOD, OTHER_MONTH]);
        const march = { month: 9, year: PERIOD.year };
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM suppliers WHERE id = ${supplier.id} FOR NO KEY UPDATE`; });
        const writer = settle(SupplierService.update(supplier.slug, { source: "IMPORT" }, ACTOR));
        await waitForLockWaiters(1);

        const saved = await saveWorkOrder({ item_id: rm.id, ...march, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }, ACTOR);
        await hold.release();

        expect(saved).toBeTruthy();
        expect(await writer).toMatchObject({ error: SET_CHANGED });
        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
        expect(await contentIds(unitOf("FP_LOCAL", march))).toHaveLength(1);
        expect(await movedEvents(orders.map((order) => order.id))).toEqual([]);
    });

    test("AB15 order 2: a second connection holds the item row; the writer waits on it first, the General save of a new month waits second; the writer moves the old months and commits; the save answers 409 RECOMMENDATION_LOCK_SET_CHANGED with no WO of the new month", async () => {
        const { rm, supplier, orders } = await seedSupplierItem("FP_LOCAL", 10, [PERIOD, OTHER_MONTH]);
        const march = { month: 9, year: PERIOD.year };
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR NO KEY UPDATE`; });
        const writer = settle(SupplierService.update(supplier.slug, { source: "IMPORT" }, ACTOR));
        await waitForLockWaiters(1);
        const save = settle(saveWorkOrder({ item_id: rm.id, ...march, work_order_quantity: 10, expected_work_order_id: null, expected_version: 0 }, ACTOR));
        await waitForLockWaiters(2);
        await hold.release();

        expect(await writer).toMatchObject({ value: expect.anything() });
        expect(await save).toMatchObject({ error: SET_CHANGED });
        expect((await supplierRow(supplier.id)).source).toBe("IMPORT");
        expect(await contentIds(unitOf("FP_IMPORT"))).toContain(orders[0]!.id);
        expect(await prisma.rMWorkOrder.count({ where: { item_id: rm.id, month: march.month, year: march.year } })).toBe(0);
        expect(await movedEvents(orders.map((order) => order.id))).toHaveLength(4);
    });
});

describe("the supplier import (PE3): the chunk takes the unit locks before its supplier and item rows", () => {
    function importJob(): Job<SupplierImportJobPayload> {
        return { data: { import_id: randomUUID(), mode: "update", actorEmail: ACTOR }, updateProgress: async () => {} } as unknown as Job<SupplierImportJobPayload>; // reason: BullMQ Job partial
    }
    function mockImportCache(rows: SupplierImportPreviewRow[]): void {
        spyOn(ImportCacheService, "get").mockResolvedValueOnce({ rows, total: rows.length, valid: rows.length, invalid: 0 });
        spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce(undefined);
        spyOn(ImportCacheService, "remove").mockResolvedValueOnce(undefined);
        spyOn(redisClient, "del").mockResolvedValueOnce(1);
    }
    const importRowOf = (supplier: { slug: string; code: string; name: string }, source: "LOCAL" | "IMPORT"): SupplierImportPreviewRow => ({
        slug: supplier.slug, code: supplier.code, name: supplier.name, country: null, phone: null,
        currency: "IDR", source, addresses: null, errors: [], warnings: [],
    });
    const runImport = (supplier: { slug: string; code: string; name: string }, source: "LOCAL" | "IMPORT") => {
        mockImportCache([importRowOf(supplier, source)]);
        return processSupplierImportJob(importJob());
    };

    test("a source change that moves a WO out of a WAITING_APPROVAL unit answers 409 RECOMMENDATION_LOCKED and writes nothing", async () => {
        const { wo, supplier } = await seedSupplierItem("FP_LOCAL");
        await setRecommendationStage(LOCAL, "WAITING_APPROVAL");

        await expect(runImport(supplier, "IMPORT")).rejects.toMatchObject(LOCKED);

        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
        expect(await contentIds(LOCAL)).toContain(wo.id);
        expect(await movedEvents([wo.id])).toEqual([]);
    });

    test("PN4: a WO moves from a DRAFT origin into a WAITING_APPROVAL destination, and into an APPROVED destination: 409, the batch rolls back, no move row", async () => {
        for (const stage of ["WAITING_APPROVAL", "APPROVED"] as const) {
            const { wo, supplier } = await seedSupplierItem("FP_LOCAL");
            await occupy("FP_IMPORT");
            await setRecommendationStage(IMPORT, stage);

            await expect(runImport(supplier, "IMPORT")).rejects.toMatchObject(LOCKED);

            expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
            expect(await contentIds(LOCAL)).toContain(wo.id);
            expect(await movedEvents([wo.id])).toEqual([]);
            await cleanup();
        }
    });

    test("(a) origin and destination DRAFT or REVISION_REQUIRED: the import works, the WO moves, and each move writes WO_MOVED_OUT and WO_MOVED_IN with the unit identity", async () => {
        const { wo, supplier } = await seedSupplierItem("FP_LOCAL");
        await reviseUnit("FP_IMPORT");

        await runImport(supplier, "IMPORT");

        expect((await supplierRow(supplier.id)).source).toBe("IMPORT");
        expect(await contentIds(IMPORT)).toContain(wo.id);
        const events = await movedEvents([wo.id]);
        expect(events.find((event) => event.event_type === "WO_MOVED_OUT")).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_LOCAL", month: wo.month, year: wo.year });
        expect(events.find((event) => event.event_type === "WO_MOVED_IN")).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_IMPORT", month: wo.month, year: wo.year });
    });

    test("(b) origin DRAFT and two CONFIRMED_EMPTY destinations: the destination with a WO above 0 ends its confirmation, the destination with only a WO of 0 stays (BR14b)", async () => {
        const above = await seedSupplierItem("FP_LOCAL", 10, [PERIOD]);
        await addItemOfSupplier(above.supplier.id, 0, [OTHER_MONTH]);
        const { approver: ended } = await setRecommendationStage(IMPORT, "CONFIRMED_EMPTY");
        const { approver: kept } = await setRecommendationStage(unitOf("FP_IMPORT", OTHER_MONTH), "CONFIRMED_EMPTY");

        await runImport(above.supplier, "IMPORT");

        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: ended!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED" });
        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: kept!.id } })).ended_at).toBeNull();
    });

    test("an import that keeps every group is never refused", async () => {
        const { supplier } = await seedSupplierItem("FP_LOCAL");
        await setRecommendationStage(LOCAL, "WAITING_APPROVAL");

        await runImport(supplier, "LOCAL");

        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
    });

    test("the import restores a supplier from Trash: its items move and follow the stage rule", async () => {
        const { wo, supplier } = await seedSupplierItem("FP_LOCAL");
        await prisma.supplier.update({ where: { id: supplier.id }, data: { deleted_at: new Date() } });
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        await expect(runImport(supplier, "LOCAL")).rejects.toMatchObject(LOCKED);
        expect((await supplierRow(supplier.id)).deleted_at).not.toBeNull();
        expect(await contentIds(IMPORT)).toContain(wo.id);
    });

    test("held lock: the chunk waits on the held unit lock and holds no supplier or item row lock yet", async () => {
        const { rm, wo, supplier } = await seedSupplierItem("FP_LOCAL");
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = settle(runImport(supplier, "IMPORT"));
        await waitForLockWaiters(1);

        expect(await prisma.$queryRaw`SELECT id FROM suppliers WHERE id = ${supplier.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        expect(await prisma.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await contentIds(IMPORT)).toContain(wo.id);
    });

    test("a WO of a new month inserted after the first read: 409 RECOMMENDATION_LOCK_SET_CHANGED and nothing is written", async () => {
        const { rm, supplier } = await seedSupplierItem("FP_LOCAL", 10, [PERIOD]);
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = settle(runImport(supplier, "IMPORT"));
        await waitForLockWaiters(1);
        await createWorkOrder(rm.id, 10, { period: OTHER_MONTH });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect((await supplierRow(supplier.id)).source).toBe("LOCAL");
    });
});
