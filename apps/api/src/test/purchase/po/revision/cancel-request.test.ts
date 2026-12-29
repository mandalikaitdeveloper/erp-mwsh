import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { getAllPermissions } from "../../../../lib/permissions.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cancelRemainderForTest } from "../../../fixtures/cancel-remainder.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "../po-item.fixture.js";
import { cleanupItemQcPos, seedItemOrderedPo, type ItemQcPo } from "../po-item-qc.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// T14 (be-approval-doc, BR23, BR27; AC32 request, AC37 cancel, AB2): the cancel of the open quantity is a request.
// It stores one PENDING `CANCEL_REMAINDER` revision and changes no quantity, no allocation, no term, and no version.
// bun test --serial src/test/purchase/po/revision/cancel-request.test.ts

const ACTOR = "cancel-request@test.local";
const NO_ORDER = "cancel-request-noorder@test.local";
const REASON = "Supplier tidak sanggup";
const fixture = poItemFixture("PIQC-");
const SYSTEM: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
let superToken = "";
let noOrderToken = "";

const mine = { po: { supplier: { code: { startsWith: "PIQC-S-" } } } };
async function cleanup(): Promise<void> {
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseOrderChange.deleteMany({ where: mine });
    await prisma.purchaseOrderRevision.deleteMany({ where: mine });
    await cleanupItemQcPos();
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}
beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: getAllPermissions().map((p) => p.key), is_system: true, email: ACTOR });
    noOrderToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:import:read", "purchase:po:local:read"], is_system: false, email: NO_ORDER });
});
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

type Seeded = { po: ItemQcPo; allocationId: string };
/** An ORDERED item PO of one line of 300, with an allocation of 100 and a manual part of 200. */
async function seed(): Promise<Seeded> {
    const po = await seedItemOrderedPo([300]);
    const wo = await fixture.createWorkOrder(po.item_ids[0]!, 1, 2073, 1000);
    const allocation = await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: po.po_item_ids[0]!, allocated_qty: 100, cancelled_qty: 0, cancelled_line_qty: 0, created_by: ACTOR },
    });
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { manual_qty: 200 } });
    return { po, allocationId: allocation.id };
}

const bodyOf = (po: ItemQcPo, qty: number, extra: Record<string, unknown> = {}) => ({
    expected_version: 1, reason: REASON, idempotency_key: crypto.randomUUID(),
    cancellations: [{ item_slug: po.po_item_slugs[0]!, cancel_qty: qty, manual_cancel_qty: qty, allocation_cancellations: [], cancel_unit: "LINE" }],
    ...extra,
});
const patch = (po: ItemQcPo, payload: unknown, token: string | null = superToken) => app.request(`/api/app/purchase/po/${po.po_slug}/cancel`, {
    method: "PATCH",
    headers: { ...(token === null ? {} : { Authorization: `Bearer ${token}` }), "Content-Type": "application/json" },
    body: JSON.stringify(payload),
});
const stored = async (seeded: Seeded): Promise<unknown> => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: seeded.po.po_id }, select: { version: true, status: true, total_amount: true } });
    const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: seeded.po.po_item_ids[0]! }, select: { cancelled_qty: true } });
    const allocation = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: seeded.allocationId }, select: { cancelled_qty: true, cancelled_line_qty: true } });
    const terms = await prisma.purchaseOrderPaymentTerm.count({ where: { po_id: seeded.po.po_id } });
    return JSON.parse(JSON.stringify({ po, item, allocation, terms }));
};
const revisions = (poId: string) => prisma.purchaseOrderRevision.findMany({ where: { po_id: poId } });
const activityCount = () => prisma.loggingActivity.count({ where: { email: ACTOR } });

describe("AC32: the cancel request", () => {
    test("a cancel of 300 stores one PENDING CANCEL_REMAINDER row, writes REVISION_REQUESTED, and changes nothing else", async () => {
        const seeded = await seed();
        const before = await stored(seeded);

        const res = await patch(seeded.po, bodyOf(seeded.po, 300));
        const json = (await res.json()) as { data: { status: string; version: number; revision_outcome: { revision_slug: string; type: string; status: string; revision_no: number | null } } };

        expect(res.status).toBe(200);
        expect(json.data.status).toBe("ORDERED");
        expect(json.data.version).toBe(1);
        const [row, ...rest] = await revisions(seeded.po.po_id);
        expect(rest).toHaveLength(0);
        expect(row).toMatchObject({ type: "CANCEL_REMAINDER", status: "PENDING", reason: REASON, requested_by: ACTOR, po_version_at_request: 1 });
        expect((row!.request as { cancellations: unknown[] }).cancellations).toHaveLength(1);
        expect(json.data.revision_outcome).toEqual({ revision_slug: row!.slug, type: "CANCEL_REMAINDER", status: "PENDING", revision_no: null });
        expect(await stored(seeded)).toEqual(before);
        const history = await prisma.purchaseOrderChange.findMany({ where: { po_id: seeded.po.po_id }, select: { type: true, reason: true, after: true } });
        expect(history.map((entry) => entry.type)).toEqual(["REVISION_REQUESTED"]);
        expect(history[0]).toMatchObject({ reason: REASON, after: { revision_slug: row!.slug, type: "CANCEL_REMAINDER", fields: ["cancellations"] } });
        const log = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(log.map((entry) => [entry.activity, entry.description])).toEqual([["UPDATE", expect.stringContaining(`Pembatalan sisa PO ${seeded.po.po_slug} diajukan`)]]);
    });

    test("a cancel while a revision waits answers 409 PO_REVISION_PENDING and stores nothing", async () => {
        const seeded = await seed();
        expect((await patch(seeded.po, bodyOf(seeded.po, 100))).status).toBe(200);

        const res = await patch(seeded.po, bodyOf(seeded.po, 100));

        expect(res.status).toBe(409);
        expect(((await res.json()) as { code: string }).code).toBe("PO_REVISION_PENDING");
        expect(await revisions(seeded.po.po_id)).toHaveLength(1);
    });

    test("the cancel room checks refuse at request time with their codes and store nothing", async () => {
        const seeded = await seed();
        const tooMuch = await patch(seeded.po, bodyOf(seeded.po, 301));
        const staleVersion = await patch(seeded.po, bodyOf(seeded.po, 10, { expected_version: 9 }));
        const unknownItem = await patch(seeded.po, bodyOf(seeded.po, 10, { cancellations: [{ item_slug: "unknown-item", cancel_qty: 10, manual_cancel_qty: 10, allocation_cancellations: [], cancel_unit: "LINE" }] }));

        expect([tooMuch.status, staleVersion.status, unknownItem.status]).toEqual([422, 409, 404]);
        expect(((await staleVersion.json()) as { code: string }).code).toBe("STALE_PURCHASE_ORDER_VERSION");
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: seeded.po.po_id } })).toBe(0);
    });

    test("a missing or malformed key answers 400", async () => {
        const seeded = await seed();
        const { idempotency_key: _omitted, ...withoutKey } = bodyOf(seeded.po, 10);

        const missing = await patch(seeded.po, withoutKey);
        const malformed = await patch(seeded.po, bodyOf(seeded.po, 10, { idempotency_key: "not-a-uuid" }));

        expect([missing.status, malformed.status]).toEqual([400, 400]);
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
    });

    test("AB2: the same key replays the first detail; another body under the key answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const seeded = await seed();
        const body = bodyOf(seeded.po, 300);

        const first = await patch(seeded.po, body);
        const firstJson = (await first.json()) as { data: unknown };
        const replay = await patch(seeded.po, body);
        const changed = await patch(seeded.po, { ...body, cancellations: [{ ...body.cancellations[0]!, cancel_qty: 50, manual_cancel_qty: 50 }] });

        expect([first.status, replay.status, changed.status]).toEqual([200, 200, 409]);
        expect(((await replay.json()) as { data: unknown }).data).toEqual(firstJson.data);
        expect(((await changed.json()) as { code: string }).code).toBe("IDEMPOTENCY_CONFLICT");
        expect(await revisions(seeded.po.po_id)).toHaveLength(1);
        expect(await prisma.purchaseOrderChange.count({ where: { po_id: seeded.po.po_id } })).toBe(1);
        expect(await activityCount()).toBe(1);
        const keyRow = await prisma.purchaseOrderDecisionRequest.findFirstOrThrow({ where: { po_id: seeded.po.po_id } });
        expect(keyRow.idempotency_scope).toBe(`po:${seeded.po.po_id}:cancel:${TEST_SUPERADMIN_ID}`);
    });

    test("no token answers 401; a token without the order permission answers 403", async () => {
        const seeded = await seed();

        const anonymous = await patch(seeded.po, bodyOf(seeded.po, 10), null);
        const noOrder = await patch(seeded.po, bodyOf(seeded.po, 10), noOrderToken);

        expect([anonymous.status, noOrder.status]).toEqual([401, 403]);
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
    });
});

describe("applyCancelRemainder: the effect of the approve", () => {
    test("the fixture applies the cancel core: the line, the allocation, the status, the version, and the REMAINDER_CANCELLED row", async () => {
        const seeded = await seed();

        const detail = await cancelRemainderForTest(seeded.po.po_slug, {
            expected_version: 1, reason: REASON,
            cancellations: [{ item_slug: seeded.po.po_item_slugs[0]!, cancel_qty: 300, manual_cancel_qty: 0, allocation_cancellations: [] }],
        }, SYSTEM);

        expect(detail.status).toBe("CANCELLED");
        expect(detail.version).toBe(2);
        const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: seeded.po.po_item_ids[0]! }, select: { cancelled_qty: true } });
        expect(item.cancelled_qty.toNumber()).toBe(300);
        const allocation = await prisma.pOWorkOrderAllocation.findUniqueOrThrow({ where: { id: seeded.allocationId }, select: { cancelled_qty: true } });
        expect(allocation.cancelled_qty.toNumber()).toBe(100);
        const history = await prisma.purchaseOrderChange.findMany({ where: { po_id: seeded.po.po_id }, select: { type: true } });
        expect(history.map((entry) => entry.type)).toEqual(["REMAINDER_CANCELLED"]);
        expect(await revisions(seeded.po.po_id)).toHaveLength(0);
    });
});
