import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { assertNotBelowAllocated, findFloorAllocationQuantities } from "../../../modules/application/forecast/rm/internal/rm-work-order.shared.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { itemPlanningFixture } from "../rm/fixtures/item-planning.fixture.js";
import { createSupplier } from "../../fixtures/legacy-move.fixture.js";
import { cleanupDeleteFlow } from "../../purchase/po/recommendation-approval/recommendation-approval.delete.fixtures.js";
import { groupUnitOf } from "../../purchase/po/recommendation-approval/recommendation-approval.fixtures.js";
import { WOSG, createSigner, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { tokenFor } from "../sign-off/sign-off.route-helpers.js";
import { cancelRemainderResponseForTest } from "../../fixtures/cancel-remainder.js";

// T79 (integration, BE): the Draft PO flows and the WO floor after a cancel of N17, through the real endpoints on the merged branch
// (plan T79, P3-R4-F7, P3-R4-F8, P4-R4-F10). The Draft PO of the Recommendation is made by a real approve (T36). The fixtures only build the
// state that no route reaches: a legacy unit with an unfinished APPROVED WO (the released legacy unit of BR20), and an ORDERED PO line in a
// line unit with a frozen ratio. No sleep decides an order. Every unit sits in 2095.
//   M79-2  AC23f                the WO floor of `saveWorkOrder` reads allocated − cancelled in the item unit (BR16)
const YEAR = 2095;
const ACTOR = "t79.flows@wosg.test";
const WORK_ORDER_URL = "/api/app/forecast/rm/workorder";
const WAREHOUSE_PREFIX = "t79-wh-";
const planning = itemPlanningFixture(WOSG);

let ppicToken: string;
let superToken: string;

async function cleanup() {
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { created_by: ACTOR } });
    await prisma.recommendationActionRequest.deleteMany({ where: { idempotency_scope: { startsWith: "recommendation:" } } });
    await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
    await cleanupDeleteFlow();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: WAREHOUSE_PREFIX } } });
}
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
});
beforeEach(async () => {
    await cleanup();
    const ppic = await createSigner("t79-ppic");
    ppicToken = await tokenFor(ppic, ["forecast:rm:workorder-write"]);
});
afterAll(cleanup);
useApprovalRelease();

type ErrorBody = { code?: string; message?: string; details?: Record<string, unknown> };
const errorOf = async (res: Response) => (await res.json()) as ErrorBody;
const authed = (token: string, body?: unknown) => ({
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

// M79-1 (the supplier comparison and "Tambah ke PO" next to a Recommendation draft) is removed with BR14: both routes answer 404 now.

// ---------------------------------------------------------------------------------------------------------------------
// AC23f: the floor of the WO writer after a real cancel in the line unit
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A REVISION_REQUIRED unit whose WO of 200 PCS holds an allocation of 200 PCS on an ORDERED PO line of 2 ROLL. The line frozen ratio is
 * 100 PCS per ROLL (the fixtures of T10), the item unit is PCS, and the line unit is ROLL. The PO is made as a cancel test makes it: the
 * line, the allocation, and the PO rows directly, because no route makes an ORDERED PO of an allocated line.
 */
async function reviseUnitOnRollLine(month: number) {
    const supplier = await createSupplier("t79p", "LOCAL");
    const { conversionId, units } = await planning.createConversion("T79C", "PCS", [["PCS", 100, "ROLL", 1]]);
    const rm = await planning.createRm({ sku: `${WOSG}T79F${month}`, unit: "PCS", conversionId });
    await prisma.itemSupplier.create({ data: { item_id: rm.id, supplier_id: supplier.id, unit_price: 10, currency: "IDR", is_preferred: true } });
    const workOrder = await createWorkOrder(rm.id, 200, { period: { month, year: YEAR }, status: "APPROVED" });
    const warehouse = await prisma.warehouse.create({ data: { slug: `${WAREHOUSE_PREFIX}${month}`, name: `T79 WH ${month}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `t79-po-${month}`, po_number: `T79-${month}`, supplier_id: supplier.id, destination_warehouse_id: warehouse.id, source: "MANUAL", status: "ORDERED",
            currency: "IDR", exchange_rate: 1, version: 1, po_date: new Date(Date.UTC(YEAR, month - 1, 1)), total_amount: 0, total_amount_idr: 0,
            supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR, ordered_by: ACTOR, ordered_at: new Date(),
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `t79-line-${month}`, po_id: po.id, item_id: rm.id, item_type: "RM", unit_id: units.ROLL!, item_unit_ratio_n: 100, item_unit_ratio_d: 1,
            rm_code_snapshot: rm.sku, rm_name_snapshot: rm.sku, rm_uom_snapshot: "ROLL", ordered_qty: 2, cancelled_qty: 0, manual_qty: 0, unit_price: 10,
        },
    });
    const unit = await groupUnitOf(workOrder);
    const { allocations } = await setRecommendationStage(unit, "REVISION_REQUIRED", { allocations: [{ workOrderId: workOrder.id, poItemId: line.id, allocatedQty: 200 }] });
    await prisma.pOWorkOrderAllocation.update({ where: { id: allocations[0]!.id }, data: { created_by: ACTOR } });
    return { po, line, rm, workOrder, allocationId: allocations[0]!.id, unit };
}

const cancelOneRoll = async (state: Awaited<ReturnType<typeof reviseUnitOnRollLine>>): Promise<Response> => {
    const current = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: state.po.id }, select: { version: true } });
    // T14 (BR23): the cancel endpoint stores a request; the effect runs through the core of the approve.
    return cancelRemainderResponseForTest(state.po.slug, {
        expected_version: current.version, reason: "Supplier kurang stok",
        cancellations: [{ item_slug: state.line.slug, cancel_qty: 1, manual_cancel_qty: 0, cancel_unit: "LINE", allocation_cancellations: [{ work_order_id: state.workOrder.id, cancel_qty: 1 }] }],
    });
};

/** The real WO save of T24: the id and the version come from the row as it is now. */
async function saveWorkOrder(state: Awaited<ReturnType<typeof reviseUnitOnRollLine>>, quantity: number): Promise<Response> {
    const current = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: state.workOrder.id }, select: { id: true, version: true } });
    return app.request(WORK_ORDER_URL, {
        method: "PUT", ...authed(ppicToken, {
            item_id: state.rm.id, month: state.workOrder.month, year: state.workOrder.year, work_order_quantity: quantity,
            expected_work_order_id: current.id, expected_version: current.version,
        }),
    });
}

describe("AC23f: the WO floor follows the allocation that a real PO cancel stored in the item unit (BR16, A16)", () => {
    test("M79-2: Given a REVISION_REQUIRED unit whose WO holds 200 PCS on a line of 2 ROLL at 100 PCS per ROLL, after the real cancel of 1 ROLL (100 PCS stored in the item unit) a WO save at 100 PCS works and a WO save below 100 PCS answers 422 WORK_ORDER_BELOW_ALLOCATED", async () => {
        const state = await reviseUnitOnRollLine(6);
        expect(await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: state.workOrder.id }, select: { status: true } })).toMatchObject({ status: "DRAFT" });

        const cancelled = await cancelOneRoll(state);

        expect(cancelled.status).toBe(200);
        const allocation = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: state.allocationId }, select: { allocated_qty: true, cancelled_qty: true, cancelled_line_qty: true } });
        expect([allocation.allocated_qty.toNumber(), allocation.cancelled_qty.toNumber(), allocation.cancelled_line_qty.toNumber()]).toEqual([200, 100, 1]);

        // BR13: the line still has open quantity on an ORDERED PO, so the PO links the WO. Both saves answer 409 and the WO stays at 200.
        // The old assertion (a save at the floor works, one below answers 422) moved to the floor reader below (A16, BR16).
        for (const quantity of [100, 99]) {
            const refused = await saveWorkOrder(state, quantity);
            expect(refused.status).toBe(409);
            expect((await errorOf(refused)).code).toBe("WORK_ORDER_LINKED_TO_PO");
        }
        expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: state.workOrder.id }, select: { quantity: true } })).quantity.toNumber()).toBe(200);
        const after = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: state.allocationId }, select: { allocated_qty: true, cancelled_qty: true } });
        expect([after.allocated_qty.toNumber(), after.cancelled_qty.toNumber()]).toEqual([200, 100]);
        // The floor is the held quantity, 200 − 100 = 100 PCS in the item unit (A16), and the refusal of a save below it keeps its text.
        const floor = await findFloorAllocationQuantities(prisma, [state.workOrder.id]);
        expect(floor.get(state.workOrder.id)?.toNumber()).toBe(100);
        expect(() => assertNotBelowAllocated(floor, state.workOrder.id, 99)).toThrow("(100)");
        expect(() => assertNotBelowAllocated(floor, state.workOrder.id, 100)).not.toThrow();
    }, 90_000);
});
