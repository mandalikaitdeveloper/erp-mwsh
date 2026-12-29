import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { computeRecommendationState, lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { setCorrections } from "../../../modules/application/prodev/recommendation/recommendation.service.js";
import { discard, upsert } from "../../../modules/application/prodev/work-order/work-order.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow, trashItem } from "../../forecast/sign-off/recommendation-flow.fixtures.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { ACTOR, createRmItem } from "../prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../prodev.seed.js";

// WO writer guards of the Prodev upsert, discard, and corrections (recommendation approval T24: BR3, BR14b, BR16, BR22, A29,
// PY2): the below-allocated rule (AC23b), the discard of a WO with an allocation (AC23c, AC52), the stage check after the
// unit lock, the discard and an item in Trash, the EMPTY_ENDED ending, the unit identity, and the corrections gate.
const BELOW = { statusCode: 422, code: "WORK_ORDER_BELOW_ALLOCATED" };
const LOCKED = { statusCode: 409, code: "RECOMMENDATION_LOCKED" };
const actor = () => ({ id: randomUUID(), email: ACTOR });
const NEXT_MONTH = { month: LAUNCH.month + 1, year: LAUNCH.year };

async function cleanup() {
    // The allocation rows restrict the WO rows and the PO lines restrict the items: they go before the fixture cleanup.
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await cleanupRecommendationFlow();
}
beforeEach(cleanup);
afterAll(cleanup);

let counter = 0;
/** A Projection with one component item, and a Prodev WO of `quantity` (the check constraint wants it above 0). */
async function seedProjectionOnly(period: { month: number; year: number } = LAUNCH) {
    counter += 1;
    const item = await createRmItem(`pg${counter}`);
    const { projection } = await seedProjection(`Pg${counter}`, [{ key: `PG${counter}`, bom: [{ component: item, quantity: 1 }] }]);
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, ...period };
    return { item, projection, unit };
}
async function seed(quantity = 100, period: { month: number; year: number } = LAUNCH) {
    const base = await seedProjectionOnly(period);
    const wo = await createProdevWorkOrder({ itemId: base.item.id, projectionId: base.projection.id, quantity, ...period });
    return { ...base, wo };
}
/** An allocation on a RECEIVED PO line: on the floor of BR16 (not DRAFT, not CANCELLED) and not a link of BR13 (PU3 T42). */
async function allocate(itemId: string, workOrderId: number, qty: number, cancelledQty = 0) {
    counter += 1;
    const supplier = await createSupplier(`pw${counter}`, "LOCAL");
    const created = await createPoLine({ key: `pw${counter}`, supplierId: supplier.id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty }] });
    await prisma.purchaseOrder.update({ where: { id: created.po.id }, data: { status: "RECEIVED" } });
    return created;
}
const upsertBody = (itemId: string, quantity: number, wo: { id: number; version: number } | null, period = LAUNCH) => ({
    idempotency_key: randomUUID(),
    rows: [{ item_id: itemId, ...period, quantity, expected_work_order_id: wo?.id ?? null, expected_version: wo?.version ?? null }],
});
const discardBody = (wo: { id: number; version: number }) => ({ rows: [{ work_order_id: wo.id, expected_version: wo.version }] });
const current = (id: number) => prisma.rMWorkOrder.findUnique({ where: { id } });
const allocationsOf = (workOrderId: number) => prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: workOrderId } });
const identityOf = (row: { unit_scope: string | null; unit_planning_group: string | null; unit_prodev_projection_id: string | null }) =>
    [row.unit_scope, row.unit_planning_group, row.unit_prodev_projection_id];

describe("Prodev upsert and discard: allocations (BR16)", () => {
    test("AC23b: WO 100 kg, allocated 100, cancelled 40: an upsert of 50 answers 422 and changes nothing; 60 works and the allocation stays", async () => {
        const { item, projection, wo } = await seed(100);
        await allocate(item.id, wo.id, 100, 40);

        await expect(upsert(projection.id, upsertBody(item.id, 50, wo), actor())).rejects.toMatchObject({ ...BELOW, details: [{ path: ["work_order_quantity"] }] });
        expect(Number((await current(wo.id))?.quantity)).toBe(100);
        expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: wo.id } })).toBe(0);

        await upsert(projection.id, upsertBody(item.id, 60, wo), actor());
        expect(Number((await current(wo.id))?.quantity)).toBe(60);
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 40]]);
    });

    test("AC23c, AC52: the discard of a WO with an allocation answers 409, also when it is fully cancelled; the WO and the allocation stay", async () => {
        const { item, projection, wo } = await seed(100);
        await allocate(item.id, wo.id, 100, 100);

        await expect(discard(projection.id, discardBody(wo), ACTOR)).rejects.toMatchObject({ statusCode: 409 });

        expect(await current(wo.id)).not.toBeNull();
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 100]]);
    });
});

describe("C1-R1-F9: the HTTP answer of the discard guard (T24)", () => {
    test("DELETE work-orders of a WO with a fully cancelled allocation answers 409; the WO and the allocation stay whole", async () => {
        const { item, projection, wo } = await seed(100);
        await allocate(item.id, wo.id, 100, 100);
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["prodev:manage"], is_system: false, email: ACTOR });

        const res = await app.request(`/api/app/prodev/projections/${projection.id}/work-orders`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify(discardBody(wo)),
        });

        expect(res.status).toBe(409);
        expect(await current(wo.id)).not.toBeNull();
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 100]]);
    });
});

describe("Prodev writers: the stage gate after the unit lock (BR3, AC4)", () => {
    test("AC4: a WAITING_APPROVAL unit refuses upsert and discard with 409 RECOMMENDATION_LOCKED", async () => {
        const { item, projection, wo, unit } = await seed(100);
        await setRecommendationStage(unit, "WAITING_APPROVAL");

        await expect(upsert(projection.id, upsertBody(item.id, 25, wo), actor())).rejects.toMatchObject(LOCKED);
        await expect(discard(projection.id, discardBody(wo), ACTOR)).rejects.toMatchObject(LOCKED);

        expect(Number((await current(wo.id))?.quantity)).toBe(100);
    });

    test("BR3, QA1-F5: an APPROVED unit refuses upsert and discard with 409 RECOMMENDATION_LOCKED and the WO keeps its quantity and version", async () => {
        const { item, projection, wo, unit } = await seed(100);
        await setRecommendationStage(unit, "APPROVED");
        // The stage fixture approves the WO and raises its version; the writers get that current version, so only the stage gate can refuse them.
        const approved = (await current(wo.id))!;

        await expect(upsert(projection.id, upsertBody(item.id, 25, approved), actor())).rejects.toMatchObject(LOCKED);
        await expect(discard(projection.id, discardBody(approved), ACTOR)).rejects.toMatchObject(LOCKED);

        const stored = await current(wo.id);
        expect([Number(stored?.quantity), stored?.version, stored?.status]).toEqual([100, approved.version, "APPROVED"]);
    });

    test("held lock, upsert: the unit moves to WAITING_APPROVAL while a second connection holds the unit lock; the waiting upsert answers 409", async () => {
        const { item, projection, wo, unit } = await seed(100);
        const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
        const waiting = upsert(projection.id, upsertBody(item.id, 25, wo), actor()).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setRecommendationStage(unit, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });
        expect(Number((await current(wo.id))?.quantity)).toBe(100);
    });

    test("held lock, discard: the waiting discard answers 409 RECOMMENDATION_LOCKED and the WO stays", async () => {
        const { projection, wo, unit } = await seed(100);
        const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
        const waiting = discard(projection.id, discardBody(wo), ACTOR).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setRecommendationStage(unit, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });
        expect(await current(wo.id)).not.toBeNull();
    });

    test("held lock, corrections: the waiting save answers 409 RECOMMENDATION_LOCKED after the unit moved to WAITING_APPROVAL", async () => {
        const { item, projection, unit } = await seed(100);
        const hold = await holdLock((tx) => lockUnits(tx, [unit], "EXCLUSIVE"));
        const waiting = setCorrections(projection.id, { rows: [{ item_id: item.id, quantity: 150, version: 0 }] }, ACTOR).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setRecommendationStage(unit, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: LOCKED });
        expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
    });

    test("corrections gate: a WAITING_APPROVAL unit of one month refuses the save of the whole Projection with 409 and nothing changes", async () => {
        const { item, projection, unit } = await seed(100);
        await createProdevWorkOrder({ itemId: item.id, projectionId: projection.id, quantity: 5, ...NEXT_MONTH });
        await setRecommendationStage(unit, "WAITING_APPROVAL");

        await expect(setCorrections(projection.id, { rows: [{ item_id: item.id, quantity: 150, version: 0 }] }, ACTOR)).rejects.toMatchObject(LOCKED);

        expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
    });

    test("corrections: a WO of a new month that commits between the read and the locks answers 409 STALE_VERSION and nothing changes", async () => {
        const { item, projection } = await seed(100);
        // FOR NO KEY UPDATE blocks the Projection lock of the writer but not the WO insert that points at the Projection.
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM prodev_projections WHERE id = ${projection.id} FOR NO KEY UPDATE`; });
        const waiting = setCorrections(projection.id, { rows: [{ item_id: item.id, quantity: 150, version: 0 }] }, ACTOR).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await createProdevWorkOrder({ itemId: item.id, projectionId: projection.id, quantity: 5, ...NEXT_MONTH });
        await hold.release();

        expect(await waiting).toMatchObject({ error: { statusCode: 409, code: "STALE_VERSION" } });
        expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
    });
});

describe("Prodev discard and an item in Trash (PY2, README BR3)", () => {
    test("the discard of the WO of an item in Trash answers 404 and the WO stays; after the restore the unit holds the WO again", async () => {
        const { item, projection, wo, unit } = await seed(100);
        await trashItem(item.id);
        await setRecommendationStage(unit, "CONFIRMED_EMPTY");

        await expect(discard(projection.id, discardBody(wo), ACTOR)).rejects.toMatchObject({ statusCode: 404, message: "Work Order Prodev tidak ditemukan" });

        expect(await current(wo.id)).not.toBeNull();
        await prisma.item.update({ where: { id: item.id }, data: { deleted_at: null } });
        const state = await computeRecommendationState(prisma, unit);
        expect(state.workOrderIds).toContain(wo.id);
        expect(state.hasPositiveWorkOrder).toBe(true);
    });

    test("held lock: the Trash update commits while the discard waits on the item row; the discard then answers 404 and the WO stays", async () => {
        const { item, projection, wo } = await seed(100);
        const hold = await holdLock(async (tx) => { await tx.$executeRaw`UPDATE items SET deleted_at = NOW() WHERE id = ${item.id}`; });
        const waiting = discard(projection.id, discardBody(wo), ACTOR).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await hold.release();

        expect(await waiting).toMatchObject({ error: { statusCode: 404 } });
        expect(await current(wo.id)).not.toBeNull();
    });

    test("regression: the upsert of an item in Trash answers 404 and writes nothing", async () => {
        const { item, projection, wo } = await seed(100);
        await trashItem(item.id);

        await expect(upsert(projection.id, upsertBody(item.id, 25, wo), actor())).rejects.toMatchObject({ statusCode: 404 });

        expect(Number((await current(wo.id))?.quantity)).toBe(100);
    });
});

describe("EMPTY_ENDED and the unit identity of the Prodev writers", () => {
    test("AC20b: an upsert that creates a WO of 25 kg in a CONFIRMED_EMPTY Prodev unit ends the confirmation; the unit is DRAFT", async () => {
        const { item, projection, unit } = await seedProjectionOnly();
        const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");

        await upsert(projection.id, upsertBody(item.id, 25, null), actor());

        expect(await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: ACTOR });
        expect((await computeRecommendationState(prisma, unit)).approvalStage).toBe("DRAFT");
    });

    test("A29: CREATED, QUANTITY_UPDATED, and RESET rows carry PRODEV, no group, and the Projection id", async () => {
        const { item, projection, unit } = await seedProjectionOnly();

        const created = (await upsert(projection.id, upsertBody(item.id, 40, null), actor())).result.results[0]!;
        const updated = (await upsert(projection.id, upsertBody(item.id, 55, { id: created.work_order_id, version: created.version }), actor())).result.results[0]!;
        await discard(projection.id, discardBody({ id: updated.work_order_id, version: updated.version }), ACTOR);

        const rows = await prisma.rMWorkOrderChange.findMany({ where: { item_id: item.id } });
        expect(rows.map((row) => row.type).sort()).toEqual(["CREATED", "QUANTITY_UPDATED", "RESET"]);
        for (const row of rows) expect(identityOf(row)).toEqual(["PRODEV", null, unit.scope === "PRODEV" ? unit.projectionId : null]);
    });
});
