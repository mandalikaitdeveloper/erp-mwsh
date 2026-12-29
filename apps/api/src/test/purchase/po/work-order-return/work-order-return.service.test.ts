import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { previewWorkOrderReturn, returnWorkOrders } from "../../../../modules/application/purchase/po/work-order-return/work-order-return.service.js";
import { readWorkOrderSums } from "../../../../modules/application/purchase/internal/work-order-sums.shared.js";
import type { RequestUser } from "../../../../types/index.js";
import { cleanupRecipientAccounts, seedRecipientAccount } from "../payment/payment.fixture.js";
import {
    RETURN_ACCOUNT_PREFIX, RETURN_ACTOR, RETURN_ACTOR_USER, RETURN_OTHER_USER, RETURN_SIGNER,
    cleanupReturnFixtures, seedReturnDraft,
} from "./work-order-return.fixture.js";

// bun run --cwd apps/api test ./src/test/purchase/po/work-order-return/work-order-return.service.test.ts
// T40 (be-return-revise; transaction-control BR9, BR10, BR11, BR17, BR27; AC13, AC14, AC16, AC17, AC24 setup, AB2): the WO return of a draft PO.
// The race tests are in work-order-return.races.test.ts.

const SUBMIT = "forecast:rm:submit";
beforeAll(cleanupReturnFixtures);
afterEach(cleanupReturnFixtures);
afterAll(cleanupReturnFixtures);

type ReturnBody = Parameters<typeof returnWorkOrders>[1];
const bodyOf = (workOrderIds: number[], override: Partial<ReturnBody> = {}): ReturnBody => ({
    expected_version: 1, work_order_ids: workOrderIds, reason: "Qty berubah", idempotency_key: crypto.randomUUID(), ...override,
});

/** D1 of AC13: L1 (WO-001, 100), L2 (WO-002, 50), L3 (WO-003, 30). */
const seedAc13 = () => seedReturnDraft([{ qty: 100 }, { qty: 50 }, { qty: 30 }]);

const lineRows = (poId: string) => prisma.purchaseOrderItem.findMany({ where: { po_id: poId }, orderBy: { slug: "asc" }, select: { slug: true, ordered_qty: true, manual_qty: true } });
const stateOf = async (poId: string) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, select: { status: true, version: true } });
    return { ...po, lines: (await lineRows(poId)).map((line) => `${line.slug}:${line.ordered_qty.toString()}`) };
};

describe("AC13: the return of one WO of a draft with three WOs (BR9)", () => {
    test("removes L1, keeps L2 50 and L3 30, keeps D1 a draft, bumps the version once, and writes WORK_ORDERS_RETURNED", async () => {
        const draft = await seedAc13();
        const [l1, l2, l3] = draft.lines as [typeof draft.lines[number], typeof draft.lines[number], typeof draft.lines[number]];
        const before = await readWorkOrderSums(prisma, [l1.workOrderId, l2.workOrderId, l3.workOrderId]);

        const outcome = await returnWorkOrders(draft.slug, bodyOf([l1.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR);

        expect(outcome).toEqual({ po: { slug: draft.slug, version: 2, deleted: false }, returned_work_order_ids: [l1.workOrderId], replayed: false });
        const state = await stateOf(draft.poId);
        expect(state).toMatchObject({ status: "DRAFT", version: 2 });
        expect(state.lines).toEqual([`${l2.slug}:50`, `${l3.slug}:30`].sort());
        expect(await prisma.pOWorkOrderAllocation.count({ where: { id: l1.allocationId } })).toBe(0);
        // BR17, N16: the sum of each untouched WO is equal, and the returned WO falls by its draft allocation.
        const after = await readWorkOrderSums(prisma, [l1.workOrderId, l2.workOrderId, l3.workOrderId]);
        expect(after.get(l2.workOrderId)!.equals(before.get(l2.workOrderId)!)).toBe(true);
        expect(after.get(l3.workOrderId)!.equals(before.get(l3.workOrderId)!)).toBe(true);
        expect(after.get(l1.workOrderId)!.toString()).toBe("0");
        // BR27: one WORK_ORDERS_RETURNED row at PO level, with the reason, the actor, and the line quantities.
        const rows = await prisma.purchaseOrderChange.findMany({ where: { po_id: draft.poId, type: "WORK_ORDERS_RETURNED" } });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ po_item_id: null, reason: "Qty berubah", created_by: RETURN_ACTOR });
        expect(rows[0]!.before).toMatchObject({ version: 1 });
        expect(rows[0]!.after).toMatchObject({
            version: 2,
            work_orders: [{ work_order_id: l1.workOrderId, quantity: "100.00" }],
            removed_lines: [l1.slug],
        });
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: `po-wo-return:${RETURN_ACTOR_USER.id}` } })).toBe(1);
    });

    test("AC17: one PO_RETURNED row per WO with the reason, one DRAFT_PO_WO_RETURNED event per unit, and one bell per holder of forecast:rm:submit", async () => {
        const holder = await seedRecipientAccount(RETURN_ACCOUNT_PREFIX, "holder", [SUBMIT], { user: "active" });
        const other = await seedRecipientAccount(RETURN_ACCOUNT_PREFIX, "other", ["purchase:po:local:read"], { user: "active" });
        const draft = await seedAc13();
        const [l1, l2] = draft.lines as [typeof draft.lines[number], typeof draft.lines[number]];

        await returnWorkOrders(draft.slug, bodyOf([l1.workOrderId, l2.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR);

        const changes = await prisma.rMWorkOrderChange.findMany({ where: { type: "PO_RETURNED", created_by: RETURN_ACTOR }, orderBy: { work_order_id: "asc" } });
        expect(changes.map((change) => change.work_order_id)).toEqual([l1.workOrderId, l2.workOrderId].sort((left, right) => left - right));
        expect(changes[0]).toMatchObject({
            reason: "Qty berubah", unit_scope: "RM_GROUP", unit_planning_group: "FFO", unit_prodev_projection_id: null, month: 3, year: 2059,
        });
        expect(changes.find((change) => change.work_order_id === l1.workOrderId)).toMatchObject({
            before: { po_slug: draft.slug, quantity: "100.00" }, after: { quantity: "0" },
        });
        // One unit (one APPROVER row), so one event for two WOs.
        const events = await prisma.recommendationUnitEvent.findMany({ where: { event_type: "DRAFT_PO_WO_RETURNED", sign_off: { signer_email: RETURN_SIGNER } } });
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ sign_off_id: draft.signOffId, po_slug: draft.slug, note: "Qty berubah", actor_email: RETURN_ACTOR, work_order_id: null });
        // One bell for the holder, none for another account.
        const bells = await prisma.notification.findMany({ where: { unit_event_id: events[0]!.id } });
        const mine = bells.filter((bell) => bell.account_id === holder.id);
        expect(mine).toHaveLength(1);
        expect(mine[0]).toMatchObject({ type: "RECOMMENDATION_WO_RETURNED", po_id: null, unit_event_id: events[0]!.id, category: "LOCAL" });
        expect(bells.some((bell) => bell.account_id === other.id)).toBe(false);
    });

    test("a manual line part stays: the line falls to its manual quantity and the draft stays", async () => {
        const draft = await seedReturnDraft([{ qty: 60, ordered: 100, manual: 40 }]);
        const [line] = draft.lines as [typeof draft.lines[number]];

        const outcome = await returnWorkOrders(draft.slug, bodyOf([line.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR);

        expect(outcome.po).toEqual({ slug: draft.slug, version: 2, deleted: false });
        const rows = await lineRows(draft.poId);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.ordered_qty.toString()).toBe("40");
        expect(rows[0]!.manual_qty.toString()).toBe("40");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { po_item_id: line.id } })).toBe(0);
    });

    test("a line in a larger purchase unit goes down by the allocation through the frozen ratio", async () => {
        // Ratio 4:1: 1 line unit = 4 item units. The line holds 25 units (100 item units): 80 allocated and 5 units (20 item units) manual.
        const draft = await seedReturnDraft([{ qty: 80, ordered: 25, manual: 5, ratio: [4, 1] }]);
        const [line] = draft.lines as [typeof draft.lines[number]];

        const preview = await previewWorkOrderReturn(draft.slug, { expected_version: 1, work_order_ids: [line.workOrderId] }, RETURN_ACTOR_USER);
        await returnWorkOrders(draft.slug, bodyOf([line.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR);

        expect(preview.lines).toEqual([{ line_slug: line.slug, item_name: expect.any(String), ordered_qty_before: "25", ordered_qty_after: "5", removed: false }]);
        expect((await lineRows(draft.poId))[0]!.ordered_qty.toString()).toBe("5");
    });
});

describe("AC14: the return of the only WO of a draft deletes the draft (BR9)", () => {
    test("deletes D2 through the RETURN mode with the audit reason and a DRAFT_PO_DELETED event, and writes no change row", async () => {
        const draft = await seedReturnDraft([{ qty: 40 }]);
        const [line] = draft.lines as [typeof draft.lines[number]];

        const outcome = await returnWorkOrders(draft.slug, bodyOf([line.workOrderId], { reason: "Qty berubah" }), RETURN_ACTOR_USER, RETURN_ACTOR);

        expect(outcome).toEqual({ po: { slug: draft.slug, version: null, deleted: true }, returned_work_order_ids: [line.workOrderId], replayed: false });
        expect(await prisma.purchaseOrder.count({ where: { id: draft.poId } })).toBe(0);
        const audit = await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { po_slug: draft.slug } });
        expect(audit).toMatchObject({ reason: "Dikembalikan ke PPIC: Qty berubah", actor_email: RETURN_ACTOR, po_version: 1 });
        // data.md: the deletion audit holds the reason; no WORK_ORDERS_RETURNED row exists.
        const snapshot = audit.snapshot as { changes: Array<{ type: string }>; items: Array<{ id: string }> };
        expect(snapshot.changes.map((change) => change.type)).not.toContain("WORK_ORDERS_RETURNED");
        expect(snapshot.items.map((item) => item.id)).toEqual([line.id]);
        const deleted = await prisma.recommendationUnitEvent.findMany({ where: { event_type: "DRAFT_PO_DELETED", actor_email: RETURN_ACTOR } });
        expect(deleted).toHaveLength(1);
        expect(deleted[0]).toMatchObject({ note: "Dikembalikan ke PPIC: Qty berubah", po_slug: draft.slug, sign_off_id: draft.signOffId });
        // The WO side and the unit event of the return stay.
        expect(await prisma.rMWorkOrderChange.count({ where: { type: "PO_RETURNED", work_order_id: line.workOrderId } })).toBe(1);
        expect(await prisma.recommendationUnitEvent.count({ where: { event_type: "DRAFT_PO_WO_RETURNED", po_slug: draft.slug } })).toBe(1);
        expect((await readWorkOrderSums(prisma, [line.workOrderId])).get(line.workOrderId)!.toString()).toBe("0");
    });
});

describe("AC16: the preview (BR10)", () => {
    test("lists WO-001 RETURNED, WO-002 and WO-003 KEPT, the line before and after, draft_deleted false, and writes nothing", async () => {
        const draft = await seedAc13();
        const [l1, l2, l3] = draft.lines as [typeof draft.lines[number], typeof draft.lines[number], typeof draft.lines[number]];
        const stateBefore = await stateOf(draft.poId);

        const preview = await previewWorkOrderReturn(draft.slug, { expected_version: 1, work_order_ids: [l1.workOrderId] }, RETURN_ACTOR_USER);

        expect(preview.draft_deleted).toBe(false);
        expect(preview.work_orders.map((row) => [row.work_order_id, row.outcome, row.allocated_qty])).toEqual([
            [l1.workOrderId, "RETURNED", "100"], [l2.workOrderId, "KEPT", "50"], [l3.workOrderId, "KEPT", "30"],
        ].sort((left, right) => (left[0] as number) - (right[0] as number)));
        expect(preview.work_orders.every((row) => row.item_name.length > 0 && row.unit.length > 0)).toBe(true);
        expect(preview.lines.map((row) => [row.line_slug, row.ordered_qty_before, row.ordered_qty_after, row.removed])).toEqual([[l1.slug, "100", "0", true]]);
        expect(await stateOf(draft.poId)).toEqual(stateBefore);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-wo-return:wor-" } } })).toBe(0);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: draft.poId } })).toBe(0);
        expect(await prisma.rMWorkOrderChange.count({ where: { created_by: RETURN_ACTOR } })).toBe(0);
        expect(await prisma.recommendationUnitEvent.count({ where: { sign_off: { signer_email: RETURN_SIGNER } } })).toBe(0);
    });

    test("says draft_deleted true when every line leaves, and still writes nothing", async () => {
        const draft = await seedReturnDraft([{ qty: 40 }, { qty: 10 }]);
        const ids = draft.lines.map((line) => line.workOrderId);

        const preview = await previewWorkOrderReturn(draft.slug, { expected_version: 1, work_order_ids: ids }, RETURN_ACTOR_USER);

        expect(preview.draft_deleted).toBe(true);
        expect(preview.lines.every((row) => row.removed)).toBe(true);
        expect(await prisma.purchaseOrder.count({ where: { id: draft.poId } })).toBe(1);
    });

    test("answers the same refusals as the write: stale version 409, 400 on work_order_ids, 404", async () => {
        const draft = await seedAc13();
        const [l1] = draft.lines as [typeof draft.lines[number]];

        await expect(previewWorkOrderReturn(draft.slug, { expected_version: 9, work_order_ids: [l1.workOrderId] }, RETURN_ACTOR_USER))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        await expect(previewWorkOrderReturn(draft.slug, { expected_version: 1, work_order_ids: [987_654_321] }, RETURN_ACTOR_USER))
            .rejects.toMatchObject({ statusCode: 400, details: [{ path: ["work_order_ids"] }] });
        await expect(previewWorkOrderReturn("wor-no-such-draft", { expected_version: 1, work_order_ids: [l1.workOrderId] }, RETURN_ACTOR_USER))
            .rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("AC24 setup: a returned WO has no draft allocation", () => {
    test("after the return the WO keeps its quantity and has no allocation, so the next approve finds its whole quantity open", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const [l1] = draft.lines as [typeof draft.lines[number]];

        await returnWorkOrders(draft.slug, bodyOf([l1.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR);

        const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: l1.workOrderId }, select: { quantity: true, status: true } });
        expect(wo.quantity.toString()).toBe("100");
        expect(wo.status).toBe("APPROVED");
        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: l1.workOrderId } })).toBe(0);
    });
});

describe("the refusals (BR9, S05)", () => {
    test("a WO without a Recommendation allocation on the draft answers 400 on work_order_ids and changes nothing", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50, recommendation: false }]);
        const [l1, l2] = draft.lines as [typeof draft.lines[number], typeof draft.lines[number]];
        const stateBefore = await stateOf(draft.poId);

        // l2 holds a legacy allocation, l1 is a valid WO: one bad id refuses the whole request.
        await expect(returnWorkOrders(draft.slug, bodyOf([l1.workOrderId, l2.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, details: [{ path: ["work_order_ids"] }] });

        expect(await stateOf(draft.poId)).toEqual(stateBefore);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-wo-return:wor-" } } })).toBe(0);
        expect(await prisma.rMWorkOrderChange.count({ where: { created_by: RETURN_ACTOR } })).toBe(0);
    });

    test("a stale expected version answers 409 STALE_PURCHASE_ORDER_VERSION and writes nothing", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }], { version: 3 });
        const [l1] = draft.lines as [typeof draft.lines[number]];

        await expect(returnWorkOrders(draft.slug, bodyOf([l1.workOrderId], { expected_version: 1 }), RETURN_ACTOR_USER, RETURN_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });

        expect((await stateOf(draft.poId)).version).toBe(3);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-wo-return:wor-" } } })).toBe(0);
    });

    test("a PO that is not DRAFT answers 409 WORK_ORDER_RETURN_INVALID_STATUS, for a PO in approval and for an ordered PO", async () => {
        for (const status of ["PENDING_APPROVAL", "ORDERED"] as const) {
            const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
            const [l1] = draft.lines as [typeof draft.lines[number]];
            await prisma.purchaseOrder.update({ where: { id: draft.poId }, data: { status } });

            await expect(returnWorkOrders(draft.slug, bodyOf([l1.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR))
                .rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_RETURN_INVALID_STATUS" });
            await expect(previewWorkOrderReturn(draft.slug, { expected_version: 1, work_order_ids: [l1.workOrderId] }, RETURN_ACTOR_USER))
                .rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_RETURN_INVALID_STATUS" });

            expect(await prisma.pOWorkOrderAllocation.count({ where: { id: l1.allocationId } })).toBe(1);
        }
    });

    test("an unknown draft answers 404", async () => {
        await expect(returnWorkOrders("wor-no-such-draft", bodyOf([1]), RETURN_ACTOR_USER, RETURN_ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("a token without the delete key of the category answers 403 and writes nothing (S05)", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const [l1] = draft.lines as [typeof draft.lines[number]];
        const writeOnly: RequestUser = { id: "wor-writer", role: "staff", perms: ["purchase:po:local:write"], email: RETURN_ACTOR, is_system: false };

        await expect(returnWorkOrders(draft.slug, bodyOf([l1.workOrderId]), writeOnly, RETURN_ACTOR)).rejects.toMatchObject({ statusCode: 403 });
        await expect(previewWorkOrderReturn(draft.slug, { expected_version: 1, work_order_ids: [l1.workOrderId] }, writeOnly)).rejects.toMatchObject({ statusCode: 403 });

        expect(await prisma.pOWorkOrderAllocation.count({ where: { id: l1.allocationId } })).toBe(1);
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: { startsWith: "po-wo-return:wor-" } } })).toBe(0);
    });
});

describe("AB2: the key row (S11, scope po-wo-return:<actor id>)", () => {
    test("the same actor with the same key returns the stored result with deleted: true after a draft delete, and writes nothing", async () => {
        const draft = await seedReturnDraft([{ qty: 40 }]);
        const [line] = draft.lines as [typeof draft.lines[number]];
        const body = bodyOf([line.workOrderId]);
        const first = await returnWorkOrders(draft.slug, body, RETURN_ACTOR_USER, RETURN_ACTOR);
        const counts = async () => ({
            changes: await prisma.rMWorkOrderChange.count({ where: { created_by: RETURN_ACTOR } }),
            events: await prisma.recommendationUnitEvent.count({ where: { sign_off: { signer_email: RETURN_SIGNER } } }),
            audits: await prisma.purchaseOrderDeletionAudit.count({ where: { actor_email: RETURN_ACTOR } }),
        });
        const written = await counts();

        const replay = await returnWorkOrders(draft.slug, body, RETURN_ACTOR_USER, RETURN_ACTOR);

        expect(first.replayed).toBe(false);
        expect(replay).toEqual({ ...first, replayed: true });
        expect(replay.po.deleted).toBe(true);
        expect(await counts()).toEqual(written);
    });

    test("the same actor and key with another body answers 409 IDEMPOTENCY_CONFLICT; the order of work_order_ids does not matter", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }, { qty: 30 }]);
        const [l1, l2] = draft.lines as [typeof draft.lines[number], typeof draft.lines[number]];
        const key = crypto.randomUUID();
        await returnWorkOrders(draft.slug, bodyOf([l1.workOrderId, l2.workOrderId], { idempotency_key: key }), RETURN_ACTOR_USER, RETURN_ACTOR);

        await expect(returnWorkOrders(draft.slug, bodyOf([l1.workOrderId], { idempotency_key: key }), RETURN_ACTOR_USER, RETURN_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(returnWorkOrders(draft.slug, bodyOf([l1.workOrderId, l2.workOrderId], { idempotency_key: key, reason: "Lain" }), RETURN_ACTOR_USER, RETURN_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        const reordered = await returnWorkOrders(draft.slug, bodyOf([l2.workOrderId, l1.workOrderId], { idempotency_key: key }), RETURN_ACTOR_USER, RETURN_ACTOR);
        expect(reordered.replayed).toBe(true);
    });

    test("another actor with the same key is a new request: 404 after the delete", async () => {
        const draft = await seedReturnDraft([{ qty: 40 }]);
        const [line] = draft.lines as [typeof draft.lines[number]];
        const key = crypto.randomUUID();
        await returnWorkOrders(draft.slug, bodyOf([line.workOrderId], { idempotency_key: key }), RETURN_ACTOR_USER, RETURN_ACTOR);

        await expect(returnWorkOrders(draft.slug, bodyOf([line.workOrderId], { idempotency_key: key }), RETURN_OTHER_USER, RETURN_ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("another actor with the same key is a new request: 409 STALE_PURCHASE_ORDER_VERSION when the draft changed", async () => {
        const draft = await seedReturnDraft([{ qty: 100 }, { qty: 50 }]);
        const [l1] = draft.lines as [typeof draft.lines[number]];
        const key = crypto.randomUUID();
        await returnWorkOrders(draft.slug, bodyOf([l1.workOrderId], { idempotency_key: key }), RETURN_ACTOR_USER, RETURN_ACTOR);

        // The first return bumped the version to 2: the other actor sends version 1.
        await expect(returnWorkOrders(draft.slug, bodyOf([l1.workOrderId], { idempotency_key: key }), RETURN_OTHER_USER, RETURN_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
        expect(await prisma.purchaseOrderActionRequest.count({ where: { idempotency_scope: `po-wo-return:${RETURN_OTHER_USER.id}` } })).toBe(0);
    });
});

describe("the unit events of a return across units (BR11)", () => {
    test("two units give two events and two bells per holder", async () => {
        const holder = await seedRecipientAccount(RETURN_ACCOUNT_PREFIX, "holder", [SUBMIT], { user: "active" });
        const first = await seedReturnDraft([{ qty: 100 }]);
        // A second APPROVER row (another unit period) on a line of the same draft.
        const secondSignOff = await prisma.recommendationSignOff.create({
            data: {
                scope: "RM_GROUP", planning_group: "FFO", month: 4, year: 2059, fingerprint: "f".repeat(64), signer_account_id: "wor-signer",
                signer_email: RETURN_SIGNER, signer_name: "WOR signer", role: "APPROVER", ended_at: new Date(), ended_by: RETURN_SIGNER, end_reason: "REVOKED",
            },
        });
        const second = await seedReturnDraft([{ qty: 50 }], { signOffId: secondSignOff.id, supplierId: first.supplierId });
        // Move the line of the second seed into the first draft, so one draft holds two units.
        await prisma.purchaseOrderItem.update({ where: { id: second.lines[0]!.id }, data: { po_id: first.poId } });
        await prisma.purchaseOrder.delete({ where: { id: second.poId } });

        await returnWorkOrders(first.slug, bodyOf([first.lines[0]!.workOrderId, second.lines[0]!.workOrderId]), RETURN_ACTOR_USER, RETURN_ACTOR);

        const events = await prisma.recommendationUnitEvent.findMany({ where: { event_type: "DRAFT_PO_WO_RETURNED", sign_off: { signer_email: RETURN_SIGNER } } });
        expect(events).toHaveLength(2);
        const bells = await prisma.notification.count({ where: { account_id: holder.id, unit_event_id: { in: events.map((event) => event.id) } } });
        expect(bells).toBe(2);
        await cleanupRecipientAccounts(RETURN_ACCOUNT_PREFIX);
    });
});
