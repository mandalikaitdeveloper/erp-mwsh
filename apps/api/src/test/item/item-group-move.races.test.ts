import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { SUPPLIER_CATEGORY, takeDomainLock } from "../../lib/locks.js";
import {
    assertGroupMoveFence, assertItemBatchFence, guardGroupMove, lockGroupMoveUnits, lockItemBatchUnits, planItemBatchGroups, recordGroupMove,
} from "../../modules/application/forecast/internal/sign-off/recommendation-group-move.shared.js";
import { lockUnits } from "../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { bulkChangeItemPlanPurchaseWithClient } from "../../modules/application/item/fg/fg-plan-purchase.service.js";
import { bulkUpsertItemBatch } from "../../modules/application/item/import/bulk/bulk.upsert.js";
import type { ItemImportRecord } from "../../modules/application/item/import/import.schema.js";
import { updateItem } from "../../modules/application/item/item.service.js";
import { changeTrashStateWithClient, restoreItem, trashItem } from "../../modules/application/item/item-trash.service.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { setRecommendationStage } from "../fixtures/recommendation-units.js";
import { itemPlanningFixture } from "../forecast/rm/fixtures/item-planning.fixture.js";
import { cleanupRecommendationFlow } from "../forecast/sign-off/recommendation-flow.fixtures.js";
import { PERIOD, createItemRm, createWorkOrder, setPreferred } from "../forecast/sign-off/sign-off.fixtures.js";
import { SUPPLIER_PREFIX } from "../purchase/po/candidates/prodev-source.fixture.js";
import { after, before, inInterleavedTransaction, interleaveRaw } from "./tx-interleave.js";

// CODE review r1 of the be-core track (T34), class C1: a Trash, a restore, a supplier change, or an import reads the state of an
// item before its locks and must not miss an item that changes state between the read and the lock (C1-R1-F1 to F7). Every
// case here is a held lock or an interleave on the real database: a hook runs on another connection between two statements.
const ACTOR = "item.group.move.races@wosg.test";
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };
const SET_CHANGED = { statusCode: 409, code: "RECOMMENDATION_LOCK_SET_CHANGED" };

const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "TESTER"): SignOffUnit => ({ scope: "RM_GROUP", group, ...PERIOD });
const FFO = unitOf("FFO");
const IMPORT = unitOf("FP_IMPORT");
const TESTER = unitOf("TESTER");
const KT = itemPlanningFixture("KTT34R-");

async function cleanup() {
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
    await cleanupRecommendationFlow();
    await KT.cleanup();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}
let fragranceOilExisted = true;
beforeEach(async () => {
    await cleanup();
    fragranceOilExisted = (await prisma.itemCategory.findUnique({ where: { slug: "fragrance-oil" } })) !== null;
});
afterAll(async () => {
    await cleanup();
    if (!fragranceOilExisted) await prisma.itemCategory.deleteMany({ where: { slug: "fragrance-oil" } });
});

let counter = 0;
const nextKey = () => { counter += 1; return `${counter}`; };

type Kind = "FFO" | "FP_LOCAL" | "FP_IMPORT" | "NONE";
async function seedRm(kind: Kind, quantity = 10, status: "DRAFT" | "APPROVED" = "DRAFT") {
    const rm = await createItemRm(`R${nextKey()}`, kind);
    const wo = await createWorkOrder(rm.id, quantity, { status });
    return { rm, wo };
}
/** A second item with a WO above 0, so that the unit has content and a stage fixture can submit it. */
const occupy = (kind: Kind) => seedRm(kind, 5);

const trashedAt = (id: string) => prisma.item.findUniqueOrThrow({ where: { id }, select: { deleted_at: true } }).then((row) => row.deleted_at);
const markTrashed = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });
const markLive = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: null } });
const contentIds = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).workOrderIds;
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ value }), (error: unknown) => ({ error }));
// Every held lock is released after its test, also when an assertion fails before the test releases it.
const holds: Array<{ release: () => Promise<void> }> = [];
afterEach(async () => { for (const hold of holds.splice(0)) await hold.release(); });
const held = async (lock: Parameters<typeof holdLock>[0]) => { const hold = await holdLock(lock); holds.push(hold); return hold; };
const holdSupplierCategory = () => held((tx) => takeDomainLock(tx, SUPPLIER_CATEGORY));

async function recordOf(itemId: string, extra: Partial<ItemImportRecord> = {}): Promise<ItemImportRecord> {
    const row = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, include: { category: true, unit: true } });
    return { sku: row.sku, name: row.name, category: row.category.name, unit: row.unit.name, status: "ACTIVE", size: null, gender: null, min_stock: 5, is_others: false, ...extra };
}
const importBatch = (records: ItemImportRecord[], hooks?: Parameters<typeof interleaveRaw>[1]) => prisma.$transaction(
    (tx) => bulkUpsertItemBatch(hooks ? interleaveRaw(tx, hooks) : tx, "RM", records.map((record, index) => ({ row: index + 2, record })), ACTOR, "update", { general: true, fragrance: true }),
    { timeout: 60_000, maxWait: 10_000 },
);
const toFragranceOil = (itemId: string) => recordOf(itemId, { category: "Fragrance Oil" });
async function supplierCellOf(itemId: string, source: "LOCAL" | "IMPORT" = "LOCAL") {
    const key = nextKey();
    const supplier = await prisma.supplier.create({ data: { code: `WOSG-R34${key}`, name: `WOSG R34 ${key}`, slug: `wosg-r34-${key}`, source, currency: "IDR" } });
    return { supplier, record: await recordOf(itemId, { purchase: { supplier_code: supplier.code, unit_price: 100, currency: null, min_buy: null, lead_time: null } }) };
}

describe("C1-R1-F1: every restore path holds the shared SUPPLIER_CATEGORY lock until commit", () => {
    test("the plain restore waits for an exclusive SUPPLIER_CATEGORY holder before it reads the unit identity", async () => {
        const { rm } = await seedRm("FP_LOCAL");
        await markTrashed(rm.id);
        const hold = await holdSupplierCategory();
        const waiting = settle(restoreItem("RM", rm.id, ACTOR));

        await waitForLockWaiters(1);
        expect(await trashedAt(rm.id)).not.toBeNull();
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await trashedAt(rm.id)).toBeNull();
    });

    test("the plain Trash of a live item takes no SUPPLIER_CATEGORY lock", async () => {
        const { rm } = await seedRm("FP_LOCAL");
        const hold = await holdSupplierCategory();

        await trashItem("RM", rm.id, ACTOR);

        expect(await trashedAt(rm.id)).not.toBeNull();
        await hold.release();
    });

    test("an import batch with a restore row and no supplier cell waits for an exclusive SUPPLIER_CATEGORY holder", async () => {
        const { rm } = await seedRm("FP_LOCAL");
        await markTrashed(rm.id);
        const record = await recordOf(rm.id);
        const hold = await holdSupplierCategory();
        const waiting = settle(importBatch([record]));

        await waitForLockWaiters(1);
        expect(await trashedAt(rm.id)).not.toBeNull();
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.objectContaining({ restored: 1 }) });
    });

    test("an import batch of live items without a supplier cell takes no SUPPLIER_CATEGORY lock", async () => {
        const { rm } = await seedRm("FP_LOCAL");
        const record = await recordOf(rm.id, { name: "Renamed Without Lock" });
        const hold = await holdSupplierCategory();

        const outcome = await importBatch([record]);

        expect(outcome.updated).toBe(1);
        await hold.release();
    });
});

describe("C1-R1-F3: the import reads its prediction under the SUPPLIER_CATEGORY lock", () => {
    test("a supplier cell that turns IMPORT while the restore waits for the domain lock moves the WO into the WAITING_APPROVAL FP_IMPORT unit: 409 and the item stays in Trash", async () => {
        const { rm, wo } = await seedRm("FP_LOCAL");
        await markTrashed(rm.id);
        const { supplier, record } = await supplierCellOf(rm.id, "LOCAL");
        await occupy("FP_IMPORT");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");
        const hold = await holdSupplierCategory();
        const waiting = settle(importBatch([record]));
        await waitForLockWaiters(1);
        await prisma.supplier.update({ where: { id: supplier.id }, data: { source: "IMPORT" } });
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });
        expect(await trashedAt(rm.id)).not.toBeNull();
        expect(await contentIds(IMPORT)).not.toContain(wo.id);
    });
});

describe("C1-R1-F2: the classification of each import row is checked under the item row lock", () => {
    test("an item that the plan read as live and that is in Trash before the batch locks it: 409 and nothing is restored", async () => {
        const { rm } = await seedRm("NONE");
        const record = await toFragranceOil(rm.id);
        await occupy("NONE");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        const outcome = await settle(prisma.$transaction(async (tx) => {
            const plan = await planItemBatchGroups(tx, "RM", [{ sku: record.sku, categorySlug: "fragrance-oil", planPurchase: undefined, supplierCode: undefined }]);
            await markTrashed(rm.id);
            const fence = await lockItemBatchUnits(tx, "RM", plan);
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE`;
            await assertItemBatchFence(tx, fence);
        }));

        expect(outcome).toMatchObject({ error: SET_CHANGED });
    });

    test("the batch with a supplier cell: the item goes to Trash while the batch asks for the domain lock: 409 RECOMMENDATION_LOCKED for the WAITING_APPROVAL unit, nothing restored", async () => {
        const { rm } = await seedRm("NONE");
        const { record } = await supplierCellOf(rm.id, "LOCAL");
        await occupy("NONE");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        const outcome = await settle(importBatch([record], [before(/pg_advisory_xact_lock_shared/, async () => { await markTrashed(rm.id); })]));

        expect(outcome).toMatchObject({ error: LOCKED });
        expect(await trashedAt(rm.id)).not.toBeNull();
    });
});

describe("C1-R2-F1: a SKU that no plan row knew and that exists when the batch locks its rows", () => {
  test("another writer creates the item with a WO in FP_IMPORT while the batch waits to lock: 409 RECOMMENDATION_LOCK_SET_CHANGED, the FFO unit is WAITING_APPROVAL, nothing moves", async () => {
    const { rm: occupant } = await seedRm("FFO");
    await setRecommendationStage(FFO, "WAITING_APPROVAL");
    const key = nextKey();
    const sku = `WOSG-NEW${key}`;
    const record = await recordOf(occupant.id, { sku, name: `New ${key}`, category: "Fragrance Oil" });
    let created: { id: string; wo: number } | null = null;

    const outcome = await settle(importBatch([record], [before(/FROM items WHERE sku = ANY/, async () => {
      const rm = await createItemRm(`NEW${key}`, "NONE");
      const wo = await createWorkOrder(rm.id, 10);
      created = { id: rm.id, wo: wo.id };
    })]));

    expect(outcome).toMatchObject({ error: SET_CHANGED });
    expect(created).not.toBeNull();
    expect(await contentIds(IMPORT)).toContain(created!.wo);
    expect(await contentIds(FFO)).not.toContain(created!.wo);
  });
});

describe("BE-R2-F1: a WO that appears after the first read is checked against the actual group of the write", () => {
    // The item has no WO at the first read, so the fence holds no month for it. An inline supplier that another writer created
    // as IMPORT makes the actual group FP_IMPORT, not the predicted FP_LOCAL. The WO appears before the item row lock.
    const saveThatTurnsImport = async (actualKind: Kind, rmId: string) => settle(inInterleavedTransaction([], async (tx) => {
        const fence = await lockGroupMoveUnits(tx, new Map([[rmId, "FP_LOCAL" as const]]));
        await createWorkOrder(rmId, 10);
        await assertGroupMoveFence(tx, fence);
        const moved = await guardGroupMove(tx, fence);
        await setPreferred(rmId, actualKind);
        await recordGroupMove(tx, fence, moved, ACTOR);
    }));

    test("the actual group is FP_IMPORT, FP_IMPORT is APPROVED, and the first WO appears after the first read: 409 RECOMMENDATION_LOCK_SET_CHANGED", async () => {
        const rm = await createItemRm(`R${nextKey()}`, "FP_LOCAL");
        await occupy("FP_IMPORT");
        await setRecommendationStage(IMPORT, "APPROVED");

        const outcome = await saveThatTurnsImport("FP_IMPORT", rm.id);

        expect(outcome).toMatchObject({ error: SET_CHANGED });
    });

    test("the actual group is the predicted group: the WO that appeared does not stop the save", async () => {
        const rm = await createItemRm(`R${nextKey()}`, "FP_LOCAL");

        const outcome = await saveThatTurnsImport("FP_LOCAL", rm.id);

        expect(outcome).toMatchObject({ value: undefined });
    });
});

describe("C1-R1-F4: a failed row-lock check of the Trash or the restore stops the transition", () => {
    test("the restore: the item is live at the lock check and in Trash right after it, with its unit submitted: 409 RECOMMENDATION_LOCK_SET_CHANGED and the item stays in Trash", async () => {
        const { rm } = await seedRm("FFO");
        await occupy("FFO");
        const outcome = await settle(inInterleavedTransaction([after(/deleted_at IS NOT NULL FOR UPDATE/, async () => {
            await markTrashed(rm.id);
            await setRecommendationStage(FFO, "WAITING_APPROVAL");
        })], (tx) => changeTrashStateWithClient(tx, "RESTORE", "RM", rm.id, ACTOR)));

        expect(outcome).toMatchObject({ error: SET_CHANGED });
        expect(await trashedAt(rm.id)).not.toBeNull();
    });

    test("the Trash: the item is in Trash at the lock check and live again right after it, with its unit submitted: 409 RECOMMENDATION_LOCK_SET_CHANGED and the item stays live", async () => {
        const { rm } = await seedRm("FFO");
        await occupy("FFO");
        const outcome = await settle(inInterleavedTransaction([
            before(/deleted_at IS NULL FOR UPDATE/, async () => { await markTrashed(rm.id); }),
            after(/deleted_at IS NULL FOR UPDATE/, async () => {
                await markLive(rm.id);
                await setRecommendationStage(FFO, "WAITING_APPROVAL");
            }),
        ], (tx) => changeTrashStateWithClient(tx, "TRASH", "RM", rm.id, ACTOR)));

        expect(outcome).toMatchObject({ error: SET_CHANGED });
        expect(await trashedAt(rm.id)).toBeNull();
    });
});

describe("C1-R1-F5: the bulk plan_purchase change covers only the items that the prediction read as live", () => {
    test("a KT FG item that leaves Trash after the prediction and before the row lock: 409 RECOMMENDATION_LOCK_SET_CHANGED, the setting and the WO stay", async () => {
        const kt = await KT.createFg({ sku: `KTT34R-${nextKey()}`, planPurchase: true });
        const wo = await createWorkOrder(kt.id, 10);
        const occupant = await KT.createFg({ sku: `KTT34R-${nextKey()}`, planPurchase: true });
        await createWorkOrder(occupant.id, 5);
        await markTrashed(kt.id);
        await setRecommendationStage(TESTER, "WAITING_APPROVAL");
        const outcome = await settle(inInterleavedTransaction(
            [before(/FROM items WHERE id IN/, async () => { await markLive(kt.id); })],
            (tx) => bulkChangeItemPlanPurchaseWithClient(tx, "FG", { ids: [kt.id], plan_purchase: false }, ACTOR),
        ));

        expect(outcome).toMatchObject({ error: SET_CHANGED });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: kt.id } })).plan_purchase).toBe(true);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).toMatchObject({ status: "DRAFT" });
        expect(await contentIds(IMPORT)).not.toContain(wo.id);
    });
});

describe("C1-R1-F6: a restore row that changes the planning group is a move (A28, AC48)", () => {
    test("an APPROVED WO of the trashed item refuses the group change: 409 RECOMMENDATION_LOCKED and the item stays in Trash", async () => {
        const { rm, wo } = await seedRm("NONE", 10, "APPROVED");
        await markTrashed(rm.id);

        await expect(importBatch([await toFragranceOil(rm.id)])).rejects.toMatchObject(LOCKED);

        expect(await trashedAt(rm.id)).not.toBeNull();
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: wo.id } })).toMatchObject({ status: "APPROVED" });
    });

    test("a DRAFT WO moves with the restore: the WO is in the new unit and WO_MOVED_OUT and WO_MOVED_IN carry the unit identity", async () => {
        const { rm, wo } = await seedRm("NONE");
        await markTrashed(rm.id);

        const outcome = await importBatch([await toFragranceOil(rm.id)]);

        expect(outcome.restored).toBe(1);
        expect(await contentIds(FFO)).toContain(wo.id);
        expect(await contentIds(IMPORT)).not.toContain(wo.id);
        const events = await prisma.recommendationUnitEvent.findMany({ where: { work_order_id: wo.id } });
        expect(events.find((event) => event.event_type === "WO_MOVED_OUT")).toMatchObject({ planning_group: "FP_IMPORT", actor_email: ACTOR });
        expect(events.find((event) => event.event_type === "WO_MOVED_IN")).toMatchObject({ planning_group: "FFO", actor_email: ACTOR });
    });

    test("a restore that keeps the group writes no move row", async () => {
        const { rm, wo } = await seedRm("FFO");
        await markTrashed(rm.id);

        await importBatch([await recordOf(rm.id)]);

        expect(await trashedAt(rm.id)).toBeNull();
        expect(await prisma.recommendationUnitEvent.count({ where: { work_order_id: wo.id } })).toBe(0);
    });
});

describe("C1-R1-F7: the item save and the import take the forecast group row after the unit locks", () => {
    test("the FG save with a group change and a forecast_change waits on the unit lock without holding the forecast group row", async () => {
        const kt = await KT.createFg({ sku: `KTT34R-${nextKey()}`, planPurchase: true });
        await createWorkOrder(kt.id, 10);
        const group = await KT.createGroup(nextKey());
        const groupRow = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: group.id } });
        const row = await prisma.item.findUniqueOrThrow({ where: { id: kt.id }, include: { category: true, unit: true, size: true } });
        const hold = await held((tx) => lockUnits(tx, [TESTER], "EXCLUSIVE"));
        const waiting = settle(updateItem({
            type: "FG", id: kt.id,
            data: {
                name: row.name, category: row.category.name, unit: row.unit.name, size: row.size!.size, gender: "WOMEN", version: row.version, plan_purchase: false,
                forecast_change: { current: null, next: { id: group.id, version: groupRow.version, role: "SINGLE" } },
            },
        }, ACTOR));
        await waitForLockWaiters(1);

        expect(await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM forecast_groups WHERE id = ${group.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await contentIds(IMPORT)).toHaveLength(1);
    });
});
