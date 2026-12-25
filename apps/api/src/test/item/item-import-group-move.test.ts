import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { lockUnits } from "../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { loadUnitContent, type SignOffUnit } from "../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { bulkUpsertItemBatch } from "../../modules/application/item/import/bulk/bulk.upsert.js";
import type { ItemImportRecord } from "../../modules/application/item/import/import.schema.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { traceStatements } from "../fixtures/statements.js";
import { setRecommendationStage } from "../fixtures/recommendation-units.js";
import { REVISION_ALLOCATION_QTY, cancelPoOfLine, cleanupRecommendationFlow, createFlowWorkOrder, discontinueUnit } from "../forecast/sign-off/recommendation-flow.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../purchase/po/candidates/prodev-source.fixture.js";
import { OTHER_MONTH, PERIOD, createItemRm, createWorkOrder } from "../forecast/sign-off/sign-off.fixtures.js";
import { createRmItem } from "../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../prodev/prodev.seed.js";

// The item import and the planning group move (recommendation approval T26: BR3, BR14b, A14, A28, AC40e, AC40f, AC48, PE3, P2-R5-F2,
// P2-R6-F3, PX1): a batch of the item import changes the planning group of an item (a category change, a supplier cell) and
// restores a trashed item. It takes the unit locks before its supplier and item row locks, reads the group and the months
// again after the item locks, and follows the unit stage.
const ACTOR = "item.import.group.move@wosg.test";
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };
const SET_CHANGED = { statusCode: 409, code: "RECOMMENDATION_LOCK_SET_CHANGED" };

const unitOf = (group: "FFO" | "FP_LOCAL" | "FP_IMPORT", period: { month: number; year: number } = PERIOD): SignOffUnit => ({ scope: "RM_GROUP", group, ...period });
const FFO = unitOf("FFO");
const LOCAL = unitOf("FP_LOCAL");
const IMPORT = unitOf("FP_IMPORT");
const DISC = discontinueUnit(PERIOD.month, PERIOD.year);

async function cleanup() {
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await prisma.recommendationUnitEvent.deleteMany({ where: { event_type: { in: ["WO_MOVED_OUT", "WO_MOVED_IN"] }, year: PERIOD.year } });
    await cleanupRecommendationFlow();
}
// "fragrance-oil" is the category slug that makes the fallback group of an RM item without a supplier FFO.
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

/** An RM item with a WO of `quantity` in each period. Without a supplier the item is in FP_IMPORT (the category fallback). */
async function seedItem(kind: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "NONE", quantity = 10, periods: Array<{ month: number; year: number }> = [PERIOD]) {
    const rm = await createItemRm(`IG${nextKey()}`, kind);
    const orders = [];
    for (const period of periods) orders.push(await createWorkOrder(rm.id, quantity, { period }));
    return { rm, orders, wo: orders[0]! };
}
/** An item of FFO or FP_IMPORT with a WO of 5, so that the unit can be submitted. */
async function occupy(kind: "FFO" | "FP_LOCAL" | "FP_IMPORT" | "NONE", period = PERIOD) {
    await seedItem(kind, 5, [period]);
}

/** REVISION_REQUIRED needs an allocation: an occupant WO of the unit holds a fully cancelled one. The moving WO has none. */
async function reviseUnit(kind: "FFO" | "FP_LOCAL" | "FP_IMPORT", period = PERIOD) {
    const occupant = await createItemRm(`IG${nextKey()}`, kind);
    const wo = await createWorkOrder(occupant.id, 10, { period });
    const poSupplier = await createSupplier(`rv${nextKey()}`, "LOCAL");
    const { item: line } = await createPoLine({ key: `rv${nextKey()}`, supplierId: poSupplier.id, currency: "IDR", itemId: occupant.id, allocations: [], orderedQty: REVISION_ALLOCATION_QTY });
    await cancelPoOfLine(line.id, REVISION_ALLOCATION_QTY);
    await setRecommendationStage(unitOf(kind, period), "REVISION_REQUIRED", {
        allocations: [{ workOrderId: wo.id, poItemId: line.id, allocatedQty: REVISION_ALLOCATION_QTY, cancelledQty: REVISION_ALLOCATION_QTY }],
    });
}

/** The import record of an existing item. `category` moves the item to FFO when it is "Fragrance Oil" (no supplier). */
async function recordOf(itemId: string, extra: Partial<ItemImportRecord> = {}): Promise<ItemImportRecord> {
    const row = await prisma.item.findUniqueOrThrow({ where: { id: itemId }, include: { category: true, unit: true } });
    return { sku: row.sku, name: row.name, category: row.category.name, unit: row.unit.name, status: "ACTIVE", size: null, gender: null, min_stock: 5, is_others: false, ...extra };
}
const importBatch = (records: ItemImportRecord[]) => prisma.$transaction(
    (tx) => bulkUpsertItemBatch(tx, "RM", records.map((record, index) => ({ row: index + 2, record })), ACTOR, "update", { general: true, fragrance: true }),
    { timeout: 60_000, maxWait: 10_000 },
);
const toFragranceOil = (itemId: string) => recordOf(itemId, { category: "Fragrance Oil" });

const contentIds = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).workOrderIds;
const movedEvents = (workOrderIds: number[]) => prisma.recommendationUnitEvent.findMany({
    where: { work_order_id: { in: workOrderIds } }, orderBy: [{ work_order_id: "asc" }, { event_type: "asc" }],
});
const categoryOf = (id: string) => prisma.item.findUniqueOrThrow({ where: { id }, select: { category_id: true } }).then((row) => row.category_id);
const trashedAt = (id: string) => prisma.item.findUniqueOrThrow({ where: { id }, select: { deleted_at: true } }).then((row) => row.deleted_at);
const markTrashed = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });
const settle = <T>(promise: Promise<T>) => promise.then((value) => ({ value }), (error: unknown) => ({ error }));

describe("AC40e: an import row that moves a WO of an item to another planning group", () => {
    test("the origin unit is WAITING_APPROVAL: 409 RECOMMENDATION_LOCKED, the batch writes nothing", async () => {
        const { rm, wo } = await seedItem("NONE");
        const before = await categoryOf(rm.id);
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        await expect(importBatch([await toFragranceOil(rm.id)])).rejects.toMatchObject(LOCKED);

        expect(await categoryOf(rm.id)).toBe(before);
        expect(await contentIds(IMPORT)).toContain(wo.id);
        expect(await movedEvents([wo.id])).toEqual([]);
    });

    for (const stage of ["WAITING_APPROVAL", "APPROVED"] as const) {
        test(`PN4: a WO moves from a DRAFT origin into a ${stage} destination: 409, the batch rolls back, the WO stays, and no move row exists`, async () => {
            const { rm, wo } = await seedItem("NONE");
            const before = await categoryOf(rm.id);
            await occupy("FFO");
            await setRecommendationStage(FFO, stage);

            await expect(importBatch([await toFragranceOil(rm.id)])).rejects.toMatchObject(LOCKED);

            expect(await categoryOf(rm.id)).toBe(before);
            expect(await contentIds(IMPORT)).toContain(wo.id);
            expect(await movedEvents([wo.id])).toEqual([]);
        });
    }

    test("(a) origin and destination DRAFT or REVISION_REQUIRED: the import works, the WOs move, and each move writes WO_MOVED_OUT and WO_MOVED_IN with the unit identity", async () => {
        const { rm, wo } = await seedItem("NONE");
        await reviseUnit("FFO");

        await importBatch([await toFragranceOil(rm.id)]);

        expect(await contentIds(FFO)).toContain(wo.id);
        expect(await contentIds(IMPORT)).not.toContain(wo.id);
        const events = await movedEvents([wo.id]);
        expect(events.find((event) => event.event_type === "WO_MOVED_OUT")).toMatchObject({ scope: "RM_GROUP", planning_group: "FP_IMPORT", month: wo.month, year: wo.year, actor_email: ACTOR });
        expect(events.find((event) => event.event_type === "WO_MOVED_IN")).toMatchObject({ scope: "RM_GROUP", planning_group: "FFO", month: wo.month, year: wo.year, actor_email: ACTOR });
    });

    test("(b) origin DRAFT and two CONFIRMED_EMPTY destinations: the destination with a WO above 0 ends its confirmation, the destination with only a WO of 0 stays (BR14b)", async () => {
        const above = await seedItem("NONE", 10, [PERIOD]);
        const zero = await seedItem("NONE", 0, [OTHER_MONTH]);
        const { approver: ended } = await setRecommendationStage(FFO, "CONFIRMED_EMPTY");
        const { approver: kept } = await setRecommendationStage(unitOf("FFO", OTHER_MONTH), "CONFIRMED_EMPTY");

        await importBatch([await toFragranceOil(above.rm.id), await toFragranceOil(zero.rm.id)]);

        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: ended!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: kept!.id } })).ended_at).toBeNull();
    });

    test("a row that keeps the group is never refused: a name change while the units are WAITING_APPROVAL", async () => {
        const { rm } = await seedItem("NONE");
        await setRecommendationStage(IMPORT, "WAITING_APPROVAL");

        const outcome = await importBatch([await recordOf(rm.id, { name: "Renamed By Import" })]);

        expect(outcome.updated).toBe(1);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).name).toBe("Renamed By Import");
    });

    async function supplierCellRecord(itemId: string) {
        const key = nextKey();
        const supplier = await prisma.supplier.create({ data: { code: `WOSG-IMP${key}`, name: `WOSG IMP ${key}`, slug: `wosg-imp-${key}`, source: "LOCAL", currency: "IDR" } });
        return recordOf(itemId, { purchase: { supplier_code: supplier.code, unit_price: 100, currency: null, min_buy: null, lead_time: null } });
    }

    test("a supplier cell that makes a LOCAL supplier the preferred one moves the item from FP_IMPORT to FP_LOCAL: a WAITING_APPROVAL destination refuses with nothing written", async () => {
        const { rm, wo } = await seedItem("NONE");
        const record = await supplierCellRecord(rm.id);
        await occupy("FP_LOCAL");
        await setRecommendationStage(LOCAL, "WAITING_APPROVAL");

        await expect(importBatch([record])).rejects.toMatchObject(LOCKED);

        expect(await prisma.itemSupplier.count({ where: { item_id: rm.id } })).toBe(0);
        expect(await contentIds(IMPORT)).toContain(wo.id);
        expect(await movedEvents([wo.id])).toEqual([]);
    });

    test("a supplier cell with DRAFT units: the item moves from FP_IMPORT to FP_LOCAL and the move rows are written", async () => {
        const { rm, wo } = await seedItem("NONE");
        const record = await supplierCellRecord(rm.id);

        await importBatch([record]);

        expect(await contentIds(LOCAL)).toContain(wo.id);
        expect((await movedEvents([wo.id])).map((event) => event.event_type).sort()).toEqual(["WO_MOVED_IN", "WO_MOVED_OUT"]);
    });

    test("held lock: the unit locks come before the supplier and item locks: the batch waits on the held unit lock and holds no item row lock", async () => {
        const { rm, wo } = await seedItem("NONE");
        const record = await toFragranceOil(rm.id);
        const hold = await holdLock((tx) => lockUnits(tx, [IMPORT], "EXCLUSIVE"));
        const waiting = settle(importBatch([record]));
        await waitForLockWaiters(1);

        expect(await prisma.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await contentIds(FFO)).toContain(wo.id);
    });

    test("C1-R1-F10 held lock: a row with a supplier cell that moves the WO waits on the unit lock and holds neither the supplier row nor the item row; the supplier lock comes after the unit lock", async () => {
        const { rm, wo } = await seedItem("NONE");
        const record = await supplierCellRecord(rm.id);
        const supplierCode = record.purchase!.supplier_code;
        const hold = await holdLock((tx) => lockUnits(tx, [IMPORT], "EXCLUSIVE"));
        const waiting = settle(importBatch([record]));
        await waitForLockWaiters(1);

        const supplierFree = await prisma.$queryRaw`SELECT id FROM suppliers WHERE code = ${supplierCode} FOR UPDATE NOWAIT`;
        const itemFree = await prisma.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE NOWAIT`;
        await hold.release();

        expect(supplierFree).toHaveLength(1);
        expect(itemFree).toHaveLength(1);
        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await contentIds(LOCAL)).toContain(wo.id);
    });

    test("AC40f: a WO of a new month inserted after the first read and before the item locks: 409 RECOMMENDATION_LOCK_SET_CHANGED, the batch rolls back", async () => {
        const { rm } = await seedItem("NONE");
        const record = await toFragranceOil(rm.id);
        const before = await categoryOf(rm.id);
        const hold = await holdLock((tx) => lockUnits(tx, [IMPORT], "EXCLUSIVE"));
        const waiting = settle(importBatch([record]));
        await waitForLockWaiters(1);
        await createWorkOrder(rm.id, 10, { period: OTHER_MONTH });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await categoryOf(rm.id)).toBe(before);
    });
});

describe("C1-R1-F11 (N4, D09): the statement count of a batch that moves WOs and restores items with WOs", () => {
    /** `size` RM items with a WO each; 40% are in Trash (restore rows). Every record moves its item from FP_IMPORT to FFO. */
    async function movers(size: number): Promise<ItemImportRecord[]> {
        const records: ItemImportRecord[] = [];
        for (let index = 0; index < size; index += 1) {
            const { rm } = await seedItem("NONE");
            if (index % 5 < 2) await markTrashed(rm.id);
            records.push(await toFragranceOil(rm.id));
        }
        return records;
    }

    test("20 rows and 100 rows send the same statements, every WO moves, and each move writes its pair of events", async () => {
        const smallRecords = await movers(20);
        const small = await traceStatements(() => importBatch(smallRecords));
        const largeRecords = await movers(100);
        const large = await traceStatements(() => importBatch(largeRecords));

        expect(small.result).toMatchObject({ updated: 12, restored: 8, errors: [] });
        expect(large.result).toMatchObject({ updated: 60, restored: 40, errors: [] });
        // The VALUES list of a batch INSERT grows with the rows, so a statement is named by its first 90 characters.
        const countsOf = (statements: readonly string[]) => {
            const counts: Record<string, number> = {};
            for (const text of statements.filter((entry) => /rm_work_orders|recommendation_unit_events|recommendation_sign_offs/.test(entry))) {
                const key = text.replace(/\s+/g, " ").replace(/\$\d+/g, "$").slice(0, 90);
                counts[key] = (counts[key] ?? 0) + 1;
            }
            return counts;
        };
        expect(countsOf(large.statements)).toEqual(countsOf(small.statements));
        // C1-R2-F3: the total of ALL statements is the same, so a query per row on any table (`items` too) fails here.
        expect(large.statements.length).toBe(small.statements.length);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR, event_type: "WO_MOVED_OUT" } })).toBe(120);
        expect(await prisma.recommendationUnitEvent.count({ where: { actor_email: ACTOR, event_type: "WO_MOVED_IN" } })).toBe(120);
    }, 120_000);
});

describe("P2-R5-F2: the restore rows of the item import follow the Trash and restore guard", () => {
    const restoreRow = async (itemId: string) => importBatch([await recordOf(itemId)]);

    for (const stage of ["WAITING_APPROVAL", "APPROVED"] as const) {
        test(`the restore into a unit that was ${stage} without the item: 409 RECOMMENDATION_LOCKED, nothing written, the item stays in Trash`, async () => {
            const { rm } = await seedItem("FFO");
            await occupy("FFO");
            await markTrashed(rm.id);
            await setRecommendationStage(FFO, stage);

            await expect(restoreRow(rm.id)).rejects.toMatchObject(LOCKED);

            expect(await trashedAt(rm.id)).not.toBeNull();
        });
    }

    test("the restore into a CONFIRMED_EMPTY unit with a WO above 0 works and the confirmation ends", async () => {
        const { rm, wo } = await seedItem("FFO", 10);
        await markTrashed(rm.id);
        const { approver } = await setRecommendationStage(FFO, "CONFIRMED_EMPTY");

        const outcome = await restoreRow(rm.id);

        expect(outcome.restored).toBe(1);
        expect(await trashedAt(rm.id)).toBeNull();
        expect(await contentIds(FFO)).toContain(wo.id);
        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
    });

    test("the restore of an item whose WO is 0 into a CONFIRMED_EMPTY unit keeps the confirmation", async () => {
        const { rm } = await seedItem("FFO", 0);
        await markTrashed(rm.id);
        const { approver } = await setRecommendationStage(FFO, "CONFIRMED_EMPTY");

        await restoreRow(rm.id);

        expect(await trashedAt(rm.id)).toBeNull();
        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).ended_at).toBeNull();
    });

    test("P2-R6-F3: the restore into a DRAFT unit and into a REVISION_REQUIRED unit works", async () => {
        const draft = await seedItem("FFO", 10);
        await markTrashed(draft.rm.id);
        await restoreRow(draft.rm.id);
        expect(await trashedAt(draft.rm.id)).toBeNull();

        const revision = await seedItem("FP_LOCAL", 10);
        await reviseUnit("FP_LOCAL");
        await markTrashed(revision.rm.id);
        await restoreRow(revision.rm.id);
        expect(await trashedAt(revision.rm.id)).toBeNull();
        expect(await contentIds(LOCAL)).toContain(revision.wo.id);
    });

    test("PX1: an item whose WOs sit in a Prodev unit: a WAITING_APPROVAL unit refuses the restore with nothing written; a DRAFT unit holds the WO in its content again", async () => {
        const item = await createRmItem(`t26${nextKey()}`);
        const { projection } = await seedProjection(`T26${nextKey()}`, [{ key: `TF${nextKey()}`, bom: [{ component: item, quantity: 1 }] }]);
        const wo = await createProdevWorkOrder({ itemId: item.id, projectionId: projection.id, quantity: 20, ...LAUNCH });
        const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, ...LAUNCH };
        const second = await createRmItem(`t26b${nextKey()}`);
        await createProdevWorkOrder({ itemId: second.id, projectionId: projection.id, quantity: 5, ...LAUNCH });
        await markTrashed(item.id);
        await setRecommendationStage(unit, "WAITING_APPROVAL");

        await expect(restoreRow(item.id)).rejects.toMatchObject(LOCKED);
        expect(await trashedAt(item.id)).not.toBeNull();
        await prisma.recommendationSignOff.deleteMany({ where: { scope: "PRODEV", prodev_projection_id: projection.id } });

        await restoreRow(item.id);
        expect(await trashedAt(item.id)).toBeNull();
        expect(await contentIds(unit)).toContain(wo.id);
    });

    test("PX1: an item whose WO sits in the Discontinue unit: a WAITING_APPROVAL unit refuses the restore with nothing written", async () => {
        const item = await createItemRm(`D${nextKey()}`, "FFO");
        await createFlowWorkOrder({ itemId: item.id, quantity: 20, month: DISC.month, year: DISC.year, source: "DISCONTINUE" });
        const other = await createItemRm(`D${nextKey()}`, "FFO");
        await createFlowWorkOrder({ itemId: other.id, quantity: 5, month: DISC.month, year: DISC.year, source: "DISCONTINUE" });
        await markTrashed(item.id);
        await setRecommendationStage(DISC, "WAITING_APPROVAL");

        await expect(restoreRow(item.id)).rejects.toMatchObject(LOCKED);
        expect(await trashedAt(item.id)).not.toBeNull();
    });

    test("the unit locks come before the supplier and item locks: the restore row waits on the held unit lock and holds no item row lock", async () => {
        const { rm, wo } = await seedItem("FFO");
        await markTrashed(rm.id);
        const record = await recordOf(rm.id);
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        const waiting = settle(importBatch([record]));
        await waitForLockWaiters(1);

        expect(await prisma.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE NOWAIT`).toHaveLength(1);
        await hold.release();

        expect(await waiting).toMatchObject({ value: expect.anything() });
        expect(await trashedAt(rm.id)).toBeNull();
        expect(await contentIds(FFO)).toContain(wo.id);
    });

    test("PI2: a source change of the preferred supplier by a direct update after the first read: the re-read after the locks answers 409 RECOMMENDATION_LOCK_SET_CHANGED, the batch rolls back, the item stays in Trash", async () => {
        const rm = await createItemRm(`R${nextKey()}`, "FP_LOCAL");
        const wo = await createWorkOrder(rm.id, 10);
        await markTrashed(rm.id);
        const record = await recordOf(rm.id);
        const hold = await holdLock((tx) => lockUnits(tx, [LOCAL], "EXCLUSIVE"));
        const waiting = settle(importBatch([record]));
        await waitForLockWaiters(1);
        await prisma.supplier.updateMany({ where: { item_suppliers: { some: { item_id: rm.id } } }, data: { source: "IMPORT" } });
        await hold.release();

        expect(await waiting).toMatchObject({ error: SET_CHANGED });
        expect(await trashedAt(rm.id)).not.toBeNull();
        expect(await prisma.rMWorkOrder.findUnique({ where: { id: wo.id } })).not.toBeNull();
    });

    test("a row of a live item is an update, not a restore, and takes no restore guard: a WAITING_APPROVAL unit does not refuse it", async () => {
        const { rm } = await seedItem("FFO");
        await setRecommendationStage(FFO, "WAITING_APPROVAL");

        const outcome = await importBatch([await recordOf(rm.id, { name: "Live Rename" })]);

        expect(outcome.updated).toBe(1);
        expect(outcome.restored).toBe(0);
    });
});
