import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { computeRecommendationState, lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { saveWorkOrders } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow, restoreItem, trashItem } from "../sign-off/recommendation-flow.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemRm, setItemAnchor, setItemRecipe } from "./discontinue.fixtures.js";

// WO writer guards of the Discontinue monthly save (recommendation approval T24: BR3, BR14b, BR16, BR22, A29, PX2, PY2):
// the below-allocated rule (AC23b), the Hapus of a WO with an allocation (AC52), the stage check after the unit lock, an item
// in Trash, the EMPTY_ENDED ending, and the unit identity of the change rows.
const SAVER = { id: randomUUID(), email: "fdisc.saver@test.local" };
const UNIT: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };
const body = () => ({ ...PERIOD, idempotency_key: randomUUID() });
const orders = () => prisma.rMWorkOrder.findMany({ where: { source: "DISCONTINUE", ...PERIOD, item: { sku: { startsWith: "FDISC-" } } }, orderBy: { id: "asc" } });
const allocationsOf = (workOrderId: number) => prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: workOrderId } });

async function cleanup() {
    // The allocation rows restrict the WO rows and the PO lines restrict the items: they go before the fixture cleanup.
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await cleanupRecommendationFlow();
    await cleanupDiscontinue();
}
beforeEach(cleanup);
afterAll(cleanup);

/** FG item whose anchor makes the target of the component item `target` kg (the recipe needs 1 per FG, stock and Open PO are 0). */
async function seed(target: number | null) {
    const fg = await createItemFg("G1");
    const a = await createItemRm("ga");
    await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }]);
    if (target !== null) await setItemAnchor(fg, a, target);
    return { fg, a };
}
let counter = 0;
/** An allocation on a RECEIVED PO line: on the floor of BR16 (not DRAFT, not CANCELLED) and not a link of BR13 (PU3 T42). */
async function allocate(itemId: string, workOrderId: number, qty: number, cancelledQty = 0) {
    counter += 1;
    const supplier = await createSupplier(`dw${counter}`, "LOCAL");
    const created = await createPoLine({ key: `dw${counter}`, supplierId: supplier.id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty }] });
    await prisma.purchaseOrder.update({ where: { id: created.po.id }, data: { status: "RECEIVED" } });
    return created;
}
const identityOf = (row: { unit_scope: string | null; unit_planning_group: string | null; unit_prodev_projection_id: string | null }) =>
    [row.unit_scope, row.unit_planning_group, row.unit_prodev_projection_id];

describe("Discontinue save: allocations (BR16, AC23b, AC52)", () => {
    test("AC23b: WO 100 kg, allocated 100, cancelled 40, computed target 50: 422 and no change; target 60: the save works and the allocation stays whole", async () => {
        const { fg, a } = await seed(50);
        const wo = await createItemDiscontinueOrder(a, 100);
        await allocate(a.id, wo.id, 100, 40);

        await expect(saveWorkOrders(body(), SAVER)).rejects.toMatchObject({ statusCode: 422, code: "WORK_ORDER_BELOW_ALLOCATED", details: [{ path: ["work_order_quantity"] }] });
        expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version])).toEqual([[wo.id, 100, wo.version]]);
        expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: wo.id } })).toBe(0);

        await prisma.discontinueAnchor.updateMany({ where: { item_id: fg.id }, data: { quantity: 60 } });
        const result = await saveWorkOrders(body(), SAVER);

        expect(result).toMatchObject({ created: 0, updated: 1, deleted: 0, skipped: [] });
        expect(Number((await orders())[0]?.quantity)).toBe(60);
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 40]]);
    });

    test("AC52 Hapus: a computed target of 0 for a WO with allocated 100 and cancelled 100 answers 409; the WO and the allocation stay", async () => {
        const { a } = await seed(null);
        const wo = await createItemDiscontinueOrder(a, 100);
        await allocate(a.id, wo.id, 100, 100);

        await expect(saveWorkOrders(body(), SAVER)).rejects.toMatchObject({ statusCode: 409 });

        expect((await orders()).map((order) => order.id)).toEqual([wo.id]);
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 100]]);
    });

    test("a legacy unit keeps the old skip: the WO with an allocation is skipped with WORK_ORDER_HAS_PURCHASE_ALLOCATIONS", async () => {
        const { a } = await seed(50);
        const wo = await createItemDiscontinueOrder(a, 100);
        await allocate(a.id, wo.id, 100, 40);
        await markLegacyUnits([UNIT]);

        const result = await saveWorkOrders(body(), SAVER);

        expect(result.skipped.map((entry) => entry.code)).toEqual(["WORK_ORDER_HAS_PURCHASE_ALLOCATIONS"]);
        expect(Number((await orders())[0]?.quantity)).toBe(100);
    });
});

describe("C1-R1-F9: the HTTP answers of the allocation guards (T24)", () => {
    const post = async () => app.request("/api/app/forecast/discontinue/materials/work-orders", {
        method: "POST",
        headers: { Authorization: `Bearer ${await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:workorder-write"], is_system: false, email: SAVER.email })}`, "Content-Type": "application/json" },
        body: JSON.stringify(body()),
    });

    test("a computed target below the allocated quantity answers 422 WORK_ORDER_BELOW_ALLOCATED; the WO and the allocation stay whole", async () => {
        const { a } = await seed(50);
        const wo = await createItemDiscontinueOrder(a, 100);
        await allocate(a.id, wo.id, 100, 40);

        const res = await post();

        expect([res.status, ((await res.json()) as { code?: string }).code]).toEqual([422, "WORK_ORDER_BELOW_ALLOCATED"]);
        expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version])).toEqual([[wo.id, 100, wo.version]]);
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 40]]);
    });

    test("the Hapus of a WO with an allocation, also fully cancelled, answers 409; the WO and the allocation stay whole", async () => {
        const { a } = await seed(null);
        const wo = await createItemDiscontinueOrder(a, 100);
        await allocate(a.id, wo.id, 100, 100);

        const res = await post();

        expect(res.status).toBe(409);
        expect((await orders()).map((order) => order.id)).toEqual([wo.id]);
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 100]]);
    });
});

describe("Discontinue save: an item in Trash (PX2, PY2, README BR3)", () => {
    test("Trash of an item whose DRAFT WO has a target of 0, the save, then the restore: the WO and its quantity stay; no skipped entry", async () => {
        const { a } = await seed(null);
        const wo = await createItemDiscontinueOrder(a, 100);
        await trashItem(a.id);

        const result = await saveWorkOrders(body(), SAVER);
        await restoreItem(a.id);

        expect(result).toMatchObject({ created: 0, updated: 0, deleted: 0, skipped: [] });
        expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version])).toEqual([[wo.id, 100, wo.version]]);
    });

    test("held lock, target 0: the Trash update commits while the save waits on the item lock; the save leaves the WO unchanged", async () => {
        const { a } = await seed(null);
        const wo = await createItemDiscontinueOrder(a, 100);
        const hold = await holdLock(async (tx) => { await tx.$executeRaw`UPDATE items SET deleted_at = NOW() WHERE id = ${a.id}`; });
        const waiting = saveWorkOrders(body(), SAVER);
        const settled = waiting.then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await hold.release();

        expect(await settled).toMatchObject({ value: { created: 0, updated: 0, deleted: 0, skipped: [] } });
        expect((await orders()).map((order) => [order.id, Number(order.quantity)])).toEqual([[wo.id, 100]]);
    });

    test("held lock, positive target (PY2): an item with no WO gets no WO, and an item whose DRAFT WO would change keeps its WO; no skipped entry", async () => {
        // One anchor per FG item and month: two FG items, one anchor each.
        const fgFresh = await createItemFg("G2");
        const fgExisting = await createItemFg("G3");
        const fresh = await createItemRm("gb");
        const existing = await createItemRm("gc");
        await setItemRecipe(fgFresh.id, [{ componentId: fresh.id, quantity: 1 }]);
        await setItemRecipe(fgExisting.id, [{ componentId: existing.id, quantity: 1 }]);
        await setItemAnchor(fgFresh, fresh, 30);
        await setItemAnchor(fgExisting, existing, 40);
        const wo = await createItemDiscontinueOrder(existing, 20);
        const hold = await holdLock(async (tx) => { await tx.$executeRaw`UPDATE items SET deleted_at = NOW() WHERE id IN (${fresh.id}, ${existing.id})`; });
        const settled = saveWorkOrders(body(), SAVER).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await hold.release();

        expect(await settled).toMatchObject({ value: { created: 0, updated: 0, deleted: 0, skipped: [] } });
        expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version])).toEqual([[wo.id, 20, wo.version]]);
    });
});

describe("Discontinue save: the stage gate after the unit lock (BR3, AC4)", () => {
    test("AC4: a WAITING_APPROVAL unit refuses the save with 409 RECOMMENDATION_LOCKED and nothing changes", async () => {
        const { a } = await seed(50);
        const wo = await createItemDiscontinueOrder(a, 100);
        await setRecommendationStage(UNIT, "WAITING_APPROVAL");

        await expect(saveWorkOrders(body(), SAVER)).rejects.toMatchObject(LOCKED);

        expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version])).toEqual([[wo.id, 100, wo.version]]);
    });

    test("BR3, QA1-F5: an APPROVED unit refuses a quantity change by save with 409 RECOMMENDATION_LOCKED and nothing changes", async () => {
        const { a } = await seed(50);
        const wo = await createItemDiscontinueOrder(a, 100);
        await setRecommendationStage(UNIT, "APPROVED");
        // The stage fixture approves the WO and raises its version; the save reads that state, so only the stage gate can refuse it.
        const approved = (await orders()).map((order) => [order.id, Number(order.quantity), order.version, order.status]);
        expect(approved).toEqual([[wo.id, 100, wo.version + 1, "APPROVED"]]);

        await expect(saveWorkOrders(body(), SAVER)).rejects.toMatchObject(LOCKED);

        expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version, order.status])).toEqual(approved);
    });

    test("held lock: the unit moves to WAITING_APPROVAL while a second connection holds the unit lock; the waiting save answers 409", async () => {
        const { a } = await seed(50);
        const wo = await createItemDiscontinueOrder(a, 100);
        const hold = await holdLock((tx) => lockUnits(tx, [UNIT], "EXCLUSIVE"));
        const settled = saveWorkOrders(body(), SAVER).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setRecommendationStage(UNIT, "WAITING_APPROVAL");
        await hold.release();

        expect(await settled).toMatchObject({ error: LOCKED });
        expect((await orders()).map((order) => [order.id, Number(order.quantity)])).toEqual([[wo.id, 100]]);
    });
});

describe("Discontinue save: EMPTY_ENDED and the unit identity", () => {
    test("AC20b: a save that creates a WO above 0 in a CONFIRMED_EMPTY unit ends the confirmation; the unit is DRAFT", async () => {
        await seed(10);
        const { approver } = await setRecommendationStage(UNIT, "CONFIRMED_EMPTY");

        await saveWorkOrders(body(), SAVER);

        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: SAVER.email });
        expect((await computeRecommendationState(prisma, UNIT)).approvalStage).toBe("DRAFT");
    });

    test("A29: CREATED, QUANTITY_UPDATED, and RESET rows carry DISCONTINUE and no group or Projection", async () => {
        const { fg, a } = await seed(10);

        await saveWorkOrders(body(), SAVER);
        await prisma.discontinueAnchor.updateMany({ where: { item_id: fg.id }, data: { quantity: 15 } });
        await saveWorkOrders(body(), SAVER);
        await prisma.discontinueAnchor.deleteMany({ where: { item_id: fg.id } });
        await saveWorkOrders(body(), SAVER);

        const rows = await prisma.rMWorkOrderChange.findMany({ where: { item_id: a.id } });
        expect(rows.map((row) => row.type).sort()).toEqual(["CREATED", "QUANTITY_UPDATED", "RESET"]);
        for (const row of rows) expect(identityOf(row)).toEqual(["DISCONTINUE", null, null]);
    });
});

// CODE branch review r2 (T85), BE-R2-F3: the computed quantity of a save is a WO quantity, so it takes the bound of the PO line
// quantity (1,000,000,000, BR28). The request schema cannot see it, because the server computes the quantity from the anchors; an
// anchor has its own bound, so a component with a need ratio of 2 reaches a target above the bound (anchor 500,000,001 x 2).
describe("Discontinue save: the WO quantity bound (BR28, BE-R2-F3)", () => {
    /** The anchor item A needs `anchor` (recipe quantity 1); the component B needs `anchor` times 2 (stock and Open PO are 0). */
    async function seedRatio(anchor: number) {
        const fg = await createItemFg("G1");
        const a = await createItemRm("ga");
        const b = await createItemRm("gb");
        await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }, { componentId: b.id, quantity: 2 }]);
        await setItemAnchor(fg, a, anchor);
        return { fg, a, b };
    }

    test("a computed target of 1,000,000,002 (anchor 500,000,001, ratio 2) answers 422 with the quantity field and creates no WO", async () => {
        await seedRatio(500_000_001);

        await expect(saveWorkOrders(body(), SAVER)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["work_order_quantity"] }] });

        expect(await orders()).toEqual([]);
        expect(await prisma.rMWorkOrderChange.count({ where: { item: { sku: { startsWith: "FDISC-" } } } })).toBe(0);
        expect(await prisma.discontinueWorkOrderBatch.count({ where: PERIOD })).toBe(0);
    });

    test("a computed target of exactly 1,000,000,000 is saved", async () => {
        await seedRatio(500_000_000);

        expect(await saveWorkOrders(body(), SAVER)).toMatchObject({ created: 2, updated: 0, deleted: 0 });

        expect((await orders()).map((order) => Number(order.quantity)).sort((left, right) => left - right)).toEqual([500_000_000, 1_000_000_000]);
    });

    test("a computed target above the bound for an existing WO answers 422 and leaves the WO as it was", async () => {
        const { b } = await seedRatio(500_000_001);
        const wo = await createItemDiscontinueOrder(b, 100);

        await expect(saveWorkOrders(body(), SAVER)).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["work_order_quantity"] }] });

        expect((await orders()).map((order) => [order.id, Number(order.quantity), order.version])).toEqual([[wo.id, 100, wo.version]]);
    });

    test("a row that the save skips writes nothing, so an APPROVED WO is skipped and the bound does not refuse the save", async () => {
        const { b } = await seedRatio(500_000_001);
        const wo = await createItemDiscontinueOrder(b, 100, { status: "APPROVED" });
        // A is a new WO of 500,000,001 (below the bound); only B, the APPROVED WO, would go above it and it is skipped.
        const result = await saveWorkOrders(body(), SAVER);

        expect(result).toMatchObject({ created: 1, updated: 0, deleted: 0, skipped: [{ code: "WORK_ORDER_APPROVED" }] });
        expect((await orders()).map((order) => [order.id, Number(order.quantity)]).filter(([id]) => id === wo.id)).toEqual([[wo.id, 100]]);
    });
});
