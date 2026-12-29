import { afterAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { computeRecommendationState } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { lockUnitsOfWorkOrderId } from "../../../modules/application/forecast/internal/sign-off/recommendation-gate.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { resetWorkOrder, saveWorkOrder } from "../../../modules/application/forecast/rm/rm-forecast.service.js";
import {
    approveWorkOrderWithClient, deleteCorrectionWithClient, saveCorrectionWithClient,
} from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { markLegacyUnits, setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { SUPPLIER_PREFIX, createPoLine, createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { cleanupRecommendationFlow, insertSignOffRow } from "../sign-off/recommendation-flow.fixtures.js";
import { PERIOD, createItemRm, createWorkOrder, setPreferred } from "../sign-off/sign-off.fixtures.js";

// WO writer guards of the General save and reset (recommendation approval T24: BR3, BR14b, BR16, BR22, A29): the
// below-allocated rule (AC23b), the stage gate (AC4), the stage check after the unit lock, the planning group re-read after
// the item lock, the EMPTY_ENDED ending (AC20b, AC20c, AC20d), and the unit identity of every change row (A29).
const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const WRITER = "wo.guards.writer@wosg.test";
const BELOW = { statusCode: 422, code: "WORK_ORDER_BELOW_ALLOCATED" };

async function cleanup() {
    // The allocation rows restrict the WO rows and the PO lines restrict the items: they go before `cleanupRecommendationFlow`.
    const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
    await prisma.purchaseOrder.deleteMany({ where: mine });
    await cleanupRecommendationFlow();
}
beforeEach(cleanup);
afterAll(cleanup);

let counter = 0;
async function seed(quantity = 100) {
    counter += 1;
    const rm = await createItemRm(`GD${counter}`, "FFO");
    const wo = await createWorkOrder(rm.id, quantity);
    return { rm, wo };
}
/**
 * An allocation row of the WO on a RECEIVED PO line. The floor counts the allocations on POs that are not DRAFT and not
 * CANCELLED (BR16, PU3 T42); RECEIVED is on the floor and not a link of BR13, so the 422 floor answer stays under test.
 */
async function allocate(itemId: string, workOrderId: number, qty: number, cancelledQty = 0) {
    counter += 1;
    const supplier = await createSupplier(`wg${counter}`, "LOCAL");
    const created = await createPoLine({ key: `wg${counter}`, supplierId: supplier.id, currency: "IDR", itemId, allocations: [{ workOrderId, qty, cancelledQty }] });
    await prisma.purchaseOrder.update({ where: { id: created.po.id }, data: { status: "RECEIVED" } });
    return created;
}
const saveBody = (itemId: string, quantity: number, wo: { id: number; version: number } | null) => ({
    item_id: itemId, ...PERIOD, work_order_quantity: quantity, expected_work_order_id: wo?.id ?? null, expected_version: wo?.version ?? 0,
});
const current = (id: number) => prisma.rMWorkOrder.findUnique({ where: { id } });
const allocationsOf = (workOrderId: number) => prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: workOrderId } });
const identityOf = (row: { unit_scope: string | null; unit_planning_group: string | null; unit_prodev_projection_id: string | null }) =>
    [row.unit_scope, row.unit_planning_group, row.unit_prodev_projection_id];

describe("below-allocated rule (BR16, AC23b)", () => {
    test("AC23b: WO 100 kg, allocated 100, cancelled 40: a save of 50 answers 422 with the field work_order_quantity and changes nothing", async () => {
        const { rm, wo } = await seed(100);
        await allocate(rm.id, wo.id, 100, 40);

        await expect(saveWorkOrder(saveBody(rm.id, 50, wo), WRITER)).rejects.toMatchObject({
            ...BELOW, details: [{ path: ["work_order_quantity"] }],
        });

        expect(Number((await current(wo.id))?.quantity)).toBe(100);
        expect((await current(wo.id))?.version).toBe(wo.version);
        expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: wo.id } })).toBe(0);
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 40]]);
    });

    test("AC23b: a save of 60 (equal to allocated minus cancelled) works and the allocation stays whole", async () => {
        const { rm, wo } = await seed(100);
        await allocate(rm.id, wo.id, 100, 40);

        await saveWorkOrder(saveBody(rm.id, 60, wo), WRITER);

        expect(Number((await current(wo.id))?.quantity)).toBe(60);
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 40]]);
    });

    test("AC23b route: the 422 envelope names the field work_order_quantity (api.md → 422 row)", async () => {
        const { rm, wo } = await seed(100);
        await allocate(rm.id, wo.id, 100, 40);
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:workorder-write"], is_system: false, email: WRITER });

        const res = await app.request("/api/app/forecast/rm/workorder", {
            method: "PUT", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify(saveBody(rm.id, 50, wo)),
        });

        expect(res.status).toBe(422);
        const body = (await res.json()) as { code?: string; error?: { code?: string }; details?: Array<{ path: string[] }> };
        expect(JSON.stringify(body)).toContain("WORK_ORDER_BELOW_ALLOCATED");
        expect(JSON.stringify(body)).toContain("work_order_quantity");
    });

    test("a legacy unit keeps the old guard: any allocation answers 409 WORK_ORDER_HAS_PURCHASE_ALLOCATIONS", async () => {
        const { rm, wo } = await seed(100);
        await allocate(rm.id, wo.id, 100, 40);
        await markLegacyUnits([FFO]);

        await expect(saveWorkOrder(saveBody(rm.id, 90, wo), WRITER)).rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS" });
        expect(Number((await current(wo.id))?.quantity)).toBe(100);
    });

    test("AC23c, AC52: the reset of a WO with any allocation row answers 409, also when it is fully cancelled; the allocation stays", async () => {
        const { rm, wo } = await seed(100);
        await allocate(rm.id, wo.id, 100, 100);

        await expect(resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, wo.id, wo.version, WRITER)).rejects.toMatchObject({
            statusCode: 409, code: "WORK_ORDER_HAS_PURCHASE_ALLOCATIONS",
        });

        expect(await current(wo.id)).not.toBeNull();
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 100]]);
    });
});

describe("stage gate (BR3, AC4)", () => {
    test("AC4: a WAITING_APPROVAL unit refuses save and reset with 409 RECOMMENDATION_LOCKED and nothing changes", async () => {
        const { rm, wo } = await seed(100);
        await setRecommendationStage(FFO, "WAITING_APPROVAL");

        await expect(saveWorkOrder(saveBody(rm.id, 25, wo), WRITER)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });
        await expect(resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, wo.id, wo.version, WRITER)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });

        expect(Number((await current(wo.id))?.quantity)).toBe(100);
    });

    test("BR3, QA1-F5: an APPROVED unit refuses a quantity change by save and the reset with 409 RECOMMENDATION_LOCKED and nothing changes", async () => {
        const { rm, wo } = await seed(100);
        await setRecommendationStage(FFO, "APPROVED");
        // The stage fixture approves the WO and raises its version; the writers get that current version, so only the stage gate can refuse them.
        const approved = (await current(wo.id))!;

        await expect(saveWorkOrder(saveBody(rm.id, 25, approved), WRITER)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });
        await expect(resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, approved.id, approved.version, WRITER)).rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LOCKED" });

        const stored = await current(wo.id);
        expect([Number(stored?.quantity), stored?.version, stored?.status]).toEqual([100, approved.version, "APPROVED"]);
    });

    test("held lock, save: a second connection moves the unit to WAITING_APPROVAL before it releases the unit lock; the waiting save answers 409 (the stage check runs after the lock)", async () => {
        const { rm, wo } = await seed(100);
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        const waiting = saveWorkOrder(saveBody(rm.id, 25, wo), WRITER).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setRecommendationStage(FFO, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: { statusCode: 409, code: "RECOMMENDATION_LOCKED" } });
        expect(Number((await current(wo.id))?.quantity)).toBe(100);
    });

    test("held lock, reset: the waiting reset answers 409 RECOMMENDATION_LOCKED after the unit moved to WAITING_APPROVAL", async () => {
        const { rm, wo } = await seed(100);
        const hold = await holdLock((tx) => lockUnits(tx, [FFO], "EXCLUSIVE"));
        const waiting = resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, wo.id, wo.version, WRITER).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setRecommendationStage(FFO, "WAITING_APPROVAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: { statusCode: 409, code: "RECOMMENDATION_LOCKED" } });
        expect(await current(wo.id)).not.toBeNull();
    });

    test("the planning group is read again after the item lock: a group change in the wait answers 409 RECOMMENDATION_LOCK_SET_CHANGED and nothing changes", async () => {
        const { rm, wo } = await seed(100);
        // FOR NO KEY UPDATE blocks the writer's FOR UPDATE but not the supplier rows that point at the item.
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR NO KEY UPDATE`; });
        const waiting = saveWorkOrder(saveBody(rm.id, 25, wo), WRITER).then((value) => ({ value }), (error: unknown) => ({ error }));
        await waitForLockWaiters(1);
        await setPreferred(rm.id, "FP_LOCAL");
        await hold.release();

        expect(await waiting).toMatchObject({ error: { statusCode: 409, code: "RECOMMENDATION_LOCK_SET_CHANGED" } });
        expect(Number((await current(wo.id))?.quantity)).toBe(100);
        expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: wo.id } })).toBe(0);
    });
});

describe("EMPTY_ENDED (BR14b)", () => {
    const stateOf = () => computeRecommendationState(prisma, FFO);

    test("AC20b: a WO of 25 kg created in a CONFIRMED_EMPTY unit ends the confirmation with EMPTY_ENDED and the unit is DRAFT", async () => {
        const { approver } = await setRecommendationStage(FFO, "CONFIRMED_EMPTY");
        const rm = await createItemRm("EE1", "FFO");

        await saveWorkOrder(saveBody(rm.id, 25, null), WRITER);

        const row = await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } });
        expect(row).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: WRITER });
        expect(row.ended_at).not.toBeNull();
        expect((await stateOf()).approvalStage).toBe("DRAFT");
    });

    test("AC20c: after a reject, an emptying and a confirmation, a WO of 25 kg makes the unit DRAFT, not REVISION_REQUIRED", async () => {
        await insertSignOffRow(FFO, { role: "MAKER", fingerprint: "x".repeat(64), ended_at: new Date(), ended_by: WRITER, end_reason: "REJECTED", end_note: "reject" });
        await setRecommendationStage(FFO, "CONFIRMED_EMPTY");
        const rm = await createItemRm("EE2", "FFO");

        await saveWorkOrder(saveBody(rm.id, 25, null), WRITER);

        expect((await stateOf()).approvalStage).toBe("DRAFT");
    });

    test("a WO with quantity 0 does not end the confirmation", async () => {
        const { approver } = await setRecommendationStage(FFO, "CONFIRMED_EMPTY");
        const rm = await createItemRm("EE3", "FFO");

        await saveWorkOrder(saveBody(rm.id, 0, null), WRITER);

        expect((await prisma.recommendationSignOff.findUniqueOrThrow({ where: { id: approver!.id } })).ended_at).toBeNull();
        expect((await stateOf()).approvalStage).toBe("CONFIRMED_EMPTY");
    });

    test("AC20d race: two writers save a WO in one CONFIRMED_EMPTY unit at the same time; the confirmation ends once with one ended_by", async () => {
        const { approver } = await setRecommendationStage(FFO, "CONFIRMED_EMPTY");
        const first = await createItemRm("EE4", "FFO");
        const second = await createItemRm("EE5", "FFO");
        const hold = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM recommendation_sign_offs WHERE id = ${approver!.id} FOR UPDATE`; });
        // C1-R1-F8: the order is fixed. The first writer queues on the held row first, the second one queues behind it, so the
        // lock goes to the first writer first. The second writer then finds the row ended and must change nothing on it.
        // C1-R2-F2: each writer builds its `ended_at` when it sends its UPDATE, so the clock is set before each start: the first
        // writer stamps T1, the second one stamps T2 an hour later. A second writer that overwrote `ended_at` leaves T2.
        const firstClock = new Date("2031-03-01T10:00:00.000Z");
        const secondClock = new Date("2031-03-01T11:00:00.000Z");
        let rows;
        try {
            setSystemTime(firstClock);
            const firstRun = saveWorkOrder(saveBody(first.id, 10, null), "wo.guards.first@wosg.test");
            await waitForLockWaiters(1);
            setSystemTime(secondClock);
            const secondRun = saveWorkOrder(saveBody(second.id, 20, null), "wo.guards.second@wosg.test");
            await waitForLockWaiters(2);
            await hold.release();
            await Promise.all([firstRun, secondRun]);
            rows = await prisma.recommendationSignOff.findMany({ where: { id: approver!.id } });
        } finally {
            setSystemTime();
        }
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ end_reason: "EMPTY_ENDED", ended_by: "wo.guards.first@wosg.test" });
        // R3-F3: the final value is the exact stamp of the first writer (T1). Any overwrite, with the clock of the second writer or
        // with the `NOW()` of PostgreSQL, gives another value.
        expect(rows[0]!.ended_at!.toISOString()).toBe(firstClock.toISOString());
        // Both WOs were saved, and the confirmation still names the first writer: the second writer did not overwrite `ended_by`.
        expect(await prisma.rMWorkOrder.count({ where: { item_id: { in: [first.id, second.id] }, ...PERIOD } })).toBe(2);
        expect(await prisma.recommendationSignOff.count({ where: { scope: "RM_GROUP", planning_group: "FFO", ...PERIOD, end_reason: "EMPTY_ENDED" } })).toBe(1);
    });
});

describe("C1-R1-F9: the HTTP answer of the reset guard (T24)", () => {
    test("DELETE workorder/:item_id of a WO with a fully cancelled allocation answers 409; the WO and the allocation stay whole", async () => {
        const { rm, wo } = await seed(100);
        await allocate(rm.id, wo.id, 100, 100);
        const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:workorder-write"], is_system: false, email: WRITER });

        const res = await app.request(
            `/api/app/forecast/rm/workorder/${rm.id}?month=${PERIOD.month}&year=${PERIOD.year}&work_order_id=${wo.id}&expected_version=${wo.version}`,
            { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
        );

        expect(res.status).toBe(409);
        expect(await current(wo.id)).not.toBeNull();
        expect((await allocationsOf(wo.id)).map((row) => [Number(row.allocated_qty), Number(row.cancelled_qty)])).toEqual([[100, 100]]);
    });
});

describe("unit identity of every change row (BR22, A29)", () => {
    test("save (CREATED, QUANTITY_UPDATED) and reset (RESET) write RM_GROUP, FFO, and no Projection", async () => {
        const rm = await createItemRm("ID1", "FFO");

        const created = await saveWorkOrder(saveBody(rm.id, 40, null), WRITER);
        const createdId = created.id ?? 0;
        const updated = await saveWorkOrder(saveBody(rm.id, 55, { id: createdId, version: created.version ?? 0 }), WRITER);
        await resetWorkOrder(rm.id, PERIOD.month, PERIOD.year, createdId, updated.version ?? 0, WRITER);

        const rows = await prisma.rMWorkOrderChange.findMany({ where: { item_id: rm.id } });
        expect(rows.map((row) => row.type).sort()).toEqual(["CREATED", "QUANTITY_UPDATED", "RESET"]);
        for (const row of rows) expect(identityOf(row)).toEqual(["RM_GROUP", "FFO", null]);
    });

    test("PO4: approveWorkOrderWithClient writes the APPROVED row with the unit identity", async () => {
        const { rm, wo } = await seed(30);

        await prisma.$transaction(async (tx) => {
            const locked = await lockUnitsOfWorkOrderId(tx, wo.id);
            // The gate of the single approve refuses a new-flow unit (BR21); the writer proof calls it without the gate input.
            expect(locked).not.toBeNull();
            await approveWorkOrderWithClient(tx, { id: rm.id, itemType: "RM" }, { ...PERIOD, work_order_id: wo.id, expected_version: wo.version }, "wo.guards.approver@wosg.test", null);
        });

        const row = await prisma.rMWorkOrderChange.findFirstOrThrow({ where: { work_order_id: wo.id, type: "APPROVED" } });
        expect(identityOf(row)).toEqual(["RM_GROUP", "FFO", null]);
    });

    test("a correction without a WO stores the identity of its item and period (save and delete)", async () => {
        const rm = await createItemRm("ID2", "FFO");
        const owner = { id: rm.id, itemType: "RM" } as const;

        await prisma.$transaction((tx) => saveCorrectionWithClient(tx, owner, { ...PERIOD, quantity: 12, reason: "test", expected_version: 0 }, WRITER, null));
        await prisma.$transaction((tx) => deleteCorrectionWithClient(tx, owner, { ...PERIOD, expected_version: 1 }, WRITER, null));

        const rows = await prisma.rMWorkOrderChange.findMany({ where: { item_id: rm.id } });
        expect(rows.map((row) => [row.type, row.work_order_id]).sort()).toEqual([["CORRECTION_CLEARED", null], ["CORRECTION_UPDATED", null]]);
        for (const row of rows) expect(identityOf(row)).toEqual(["RM_GROUP", "FFO", null]);
    });
});
