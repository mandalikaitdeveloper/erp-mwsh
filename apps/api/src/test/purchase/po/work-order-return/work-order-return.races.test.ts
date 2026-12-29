import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { returnWorkOrders } from "../../../../modules/application/purchase/po/work-order-return/work-order-return.service.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import { RETURN_ACTOR, RETURN_ACTOR_USER, cleanupReturnFixtures, seedReturnDraft } from "./work-order-return.fixture.js";

// bun run --cwd apps/api test ./src/test/purchase/po/work-order-return/work-order-return.races.test.ts
// T40 (be-return-revise; AB2, BR17; L381, L475, L679): the WO return under a concurrent writer. A held-lock test makes the order
// deterministic: the writer holds the PO row until the return waits for it, then commits. No sleep decides the order.

beforeAll(cleanupReturnFixtures);
afterEach(cleanupReturnFixtures);
afterAll(cleanupReturnFixtures);

const bodyOf = (workOrderIds: number[], key = crypto.randomUUID()) => ({
    expected_version: 1, work_order_ids: workOrderIds, reason: "Qty berubah", idempotency_key: key,
});

describe("a submit commits while the return waits (BR17)", () => {
    test("the return waits on the draft row lock, then answers 409 WORK_ORDER_RETURN_INVALID_STATUS and changes nothing", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const [l1] = draft.lines as [typeof draft.lines[number]];
        const request = bodyOf([l1.workOrderId]);
        // The submit holds the PO row until its commit, with the new status and version.
        const submit = await holdLock(async (tx) => {
            await tx.purchaseOrder.update({ where: { id: draft.poId }, data: { status: "PENDING_APPROVAL", version: { increment: 1 } } });
        });

        let settled = "pending";
        const outcome = returnWorkOrders(draft.slug, request, RETURN_ACTOR_USER, RETURN_ACTOR)
            .then(() => { settled = "done"; return null; }, (error: unknown) => { settled = "refused"; return error; });
        await waitForLockWaiters(1);
        expect(settled).toBe("pending");
        await submit.release();

        expect(await outcome).toMatchObject({ statusCode: 409, code: "WORK_ORDER_RETURN_INVALID_STATUS" });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.poId }, select: { status: true, version: true } });
        expect(po).toEqual({ status: "PENDING_APPROVAL", version: 2 });
        expect(await prisma.pOWorkOrderAllocation.count({ where: { id: l1.allocationId } })).toBe(1);
        expect(await prisma.purchaseOrderItem.count({ where: { po_id: draft.poId } })).toBe(2);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_key: request.idempotency_key } })).toBe(0);
        expect(await prisma.rMWorkOrderChange.count({ where: { created_by: RETURN_ACTOR } })).toBe(0);
    });

    test("a draft edit that commits first (new version) gives 409 STALE_PURCHASE_ORDER_VERSION", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const [l1] = draft.lines as [typeof draft.lines[number]];
        const edit = await holdLock(async (tx) => {
            await tx.purchaseOrder.update({ where: { id: draft.poId }, data: { version: { increment: 1 } } });
        });

        const outcome = returnWorkOrders(draft.slug, bodyOf([l1.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR).then(() => null, (error: unknown) => error);
        await waitForLockWaiters(1);
        await edit.release();

        expect(await outcome).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await prisma.pOWorkOrderAllocation.count({ where: { id: l1.allocationId } })).toBe(1);
    });
});

describe("two parallel returns with one key (AB2, S11)", () => {
    test("make one effect: one answers first, the other replays", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const [l1] = draft.lines as [typeof draft.lines[number]];
        const request = bodyOf([l1.workOrderId]);

        const outcomes = await Promise.all([
            returnWorkOrders(draft.slug, request, RETURN_ACTOR_USER, RETURN_ACTOR),
            returnWorkOrders(draft.slug, request, RETURN_ACTOR_USER, RETURN_ACTOR),
        ]);

        expect(outcomes.map((outcome) => outcome.replayed).sort()).toEqual([false, true]);
        expect(outcomes[0].po).toEqual(outcomes[1].po);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: draft.poId }, select: { version: true } });
        expect(po.version).toBe(2);
        expect(await prisma.rMWorkOrderChange.count({ where: { type: "PO_RETURNED", created_by: RETURN_ACTOR } })).toBe(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: draft.poId, type: "WORK_ORDERS_RETURNED" } })).toBe(1);
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "DRAFT_PO_WO_RETURNED", po_slug: draft.slug } })).toBe(1);
    });

    test("two parallel returns of the same WO with two keys: the second finds no allocation and answers 400 or 409, never a second effect", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const [l1] = draft.lines as [typeof draft.lines[number]];

        const outcomes = await Promise.allSettled([
            returnWorkOrders(draft.slug, bodyOf([l1.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR),
            returnWorkOrders(draft.slug, bodyOf([l1.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR),
        ]);

        expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
        const refused = outcomes.find((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");
        expect(refused?.reason).toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await prisma.rMWorkOrderChange.count({ where: { type: "PO_RETURNED", created_by: RETURN_ACTOR } })).toBe(1);
    });
});
