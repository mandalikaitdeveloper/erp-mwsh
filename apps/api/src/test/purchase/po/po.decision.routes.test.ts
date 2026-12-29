import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { approveForm, completeDraftForGate, submitRequestInit } from "./po-gate.fixture.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";

// T7: AC20 rows for POST /:slug/submit and POST /:slug/approve (api.md error table), the
// activity log on a new effect only (BR13), and AC22 through the route.

const RUN = Date.now().toString(36).slice(-6);
const fixture = poItemFixture(`PDR${RUN}-`);
let rm: PoItemRef;
const CODE = `PDR${RUN}`;
const ACTOR = "pdr-staff@test.local";
const APPROVER = "approver@po-route.test";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
// The closed month sits one month back, whatever the fixed day is.
const PREVIOUS_MONTH_DATE = new Date(`${addPeriodMonths(BUSINESS_PERIOD, -1)}-15T00:00:00.000Z`);
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });
const setFlag = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = enabled;
};
const staff = (perms: string[], email = ACTOR) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
let workOrderId = 0;
let orderToken = "";
let publishToken = "";
let readToken = "";
let approveToken = "";
let superToken = "";

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: CODE } });
    await prisma.warehouse.deleteMany({ where: { slug: `pdr-${RUN}` } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, APPROVER] } } });
    await prisma.purchaseOrderApprovalPolicyChange.deleteMany();
    await prisma.purchaseOrderApprovalPolicy.deleteMany();
    // CODE be r1 BB-3: the approvals and flag-off submits of this file write the POL series of the draft date.
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: FIXED_NOW.toISOString().slice(0, 10).replaceAll("-", "") } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
beforeAll(async () => {
    orderToken = await staff(["purchase:po:local:read", "purchase:po:local:order"]);
    publishToken = await staff(["purchase:po:local:read", "purchase:po:local:order", "purchase:po:local:publish"]);
    readToken = await staff(["purchase:po:local:read"]);
    approveToken = await staff(["purchase:po:local:approve"], APPROVER);
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
});
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    setFlag(true);
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `pdr-${RUN}`, name: `PDR ${RUN}`, source: "LOCAL", currency: "IDR" } });
    rm = await fixture.createItem(`PDR${RUN}-RM`);
    await fixture.linkSupplier(rm.id, supplier.id, 1000);
    workOrderId = (await fixture.createWorkOrder(rm.id, BUSINESS_MONTH, BUSINESS_YEAR, 100)).id;
    await prisma.warehouse.create({ data: { slug: `pdr-${RUN}`, name: `PDR ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
});
afterEach(async () => {
    setFlag(true);
    await cleanup();
});
afterAll(() => { setSystemTime(); setFlag(true); });

async function draft(complete = true): Promise<string> {
    const created = await createDraft({
        supplier_slug: `pdr-${RUN}`, po_date: FIXED_NOW, destination_warehouse_slug: `pdr-${RUN}`,
        items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 100, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 100 }] }],
    }, system, undefined, ACTOR);
    if (complete) await completeDraftForGate(created.slug);
    return created.slug;
}
// PU3 BR2, BR6: the approve is multipart with the fixture document; the submit is JSON, or multipart with the document when the setting is off.
const post = async (token: string | null, slug: string, action: "submit" | "approve", body: Record<string, unknown>) =>
    app.request(`/api/app/purchase/po/${slug}/${action}`, action === "approve"
        ? { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: approveForm(body) }
        : await submitRequestInit(token, body));
const keyed = (version: number) => ({ expected_version: version, idempotency_key: crypto.randomUUID() });
const activityCount = (email: string) => prisma.loggingActivity.count({ where: { email } });
// po-number-format BR6: the 409 of a POL series with no free value from the last automatic value plus 1 to 999.
const GENERAL_EXHAUSTED = "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain.";
/** Runs `call` with the POL sequence of the draft's PO date at 999 (BR6), then restores it. */
async function withExhaustedPoSequence(slug: string, call: () => Promise<void>): Promise<void> {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { po_date: true } });
    const where = { prefix_period_key: { prefix: "POL", period_key: po.po_date.toISOString().slice(0, 10).replaceAll("-", "") } };
    const saved = await prisma.purchaseOrderNumberSequence.findUnique({ where });
    await prisma.purchaseOrderNumberSequence.upsert({ where, create: { ...where.prefix_period_key, last_value: 999 }, update: { last_value: 999 } });
    try {
        await call();
    } finally {
        if (saved) await prisma.purchaseOrderNumberSequence.update({ where, data: { last_value: saved.last_value } });
        else await prisma.purchaseOrderNumberSequence.delete({ where });
    }
}
const pendingVersion = async (slug: string): Promise<number> => {
    const res = await post(orderToken, slug, "submit", keyed(1));
    expect(res.status).toBe(200);
    return envelope.parse(await res.json()).data.version;
};

describe("POST /:slug/submit (AC20)", () => {
    test("401 without a token", async () => {
        expect((await post(null, await draft(), "submit", keyed(1))).status).toBe(401);
    });

    test("403 without the order key", async () => {
        expect((await post(readToken, await draft(), "submit", keyed(1))).status).toBe(403);
    });

    test("400 VALIDATION_ERROR without idempotency_key", async () => {
        const res = await post(orderToken, await draft(), "submit", { expected_version: 1 });

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    });

    test("200 PENDING_APPROVAL with one activity log; a replay is 200 with the same body and no second log", async () => {
        const slug = await draft();
        const body = keyed(1);

        const first = await post(orderToken, slug, "submit", body);
        const replay = await post(orderToken, slug, "submit", body);

        expect(first.status).toBe(200);
        expect(replay.status).toBe(200);
        const firstData = envelope.parse(await first.json()).data;
        expect(firstData.status).toBe("PENDING_APPROVAL");
        expect(envelope.parse(await replay.json()).data.version).toBe(firstData.version);
        expect(await activityCount(ACTOR)).toBe(1);
    });

    test("409 IDEMPOTENCY_CONFLICT for the same key with another payload", async () => {
        const slug = await draft();
        const key = crypto.randomUUID();
        await post(orderToken, slug, "submit", { expected_version: 1, idempotency_key: key });

        const res = await post(orderToken, slug, "submit", { expected_version: 2, idempotency_key: key });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });

    test("422 PO_INCOMPLETE for an incomplete draft", async () => {
        const slug = await draft(false);
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug } }, data: { unit_price: 0 } });
        const res = await post(orderToken, slug, "submit", keyed(1));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "PO_INCOMPLETE" });
    });

    test("404 NOT_FOUND for an unknown slug", async () => {
        const res = await post(orderToken, `missing-${RUN}`, "submit", keyed(1));

        expect(res.status).toBe(404);
    });

    test("403 FORBIDDEN with an order key of another category", async () => {
        const res = await post(await staff(["purchase:po:import:order"]), await draft(), "submit", keyed(1));

        expect(res.status).toBe(403);
    });

    test("409 STALE_PURCHASE_ORDER_VERSION for another version", async () => {
        const res = await post(orderToken, await draft(), "submit", keyed(5));

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "STALE_PURCHASE_ORDER_VERSION" });
    });

    test("409 PURCHASE_ORDER_INVALID_STATUS for a PO already submitted", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);

        const res = await post(orderToken, slug, "submit", keyed(version));

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "PURCHASE_ORDER_INVALID_STATUS" });
    });

    test("409 WORK_ORDER_ALLOCATION_OVERFLOW when the allocation passes the WO quantity", async () => {
        const slug = await draft();
        await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { quantity: 50 } });

        const res = await post(orderToken, slug, "submit", keyed(1));

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
    });

    test("422 VALIDATION_ERROR when a WO of the PO is not APPROVED", async () => {
        const slug = await draft();
        await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { status: "DRAFT" } });

        const res = await post(orderToken, slug, "submit", keyed(1));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    });

    // Hotfix 2026-11-04 (user decision): manual_reason, override_reason, an unset warehouse, and the closed month are temporarily optional.
    test("200 for a PO date in a closed month", async () => {
        // BR3 (T7): a free PO may sit in a past month; only a WO month locks the date.
        const created = await createDraft({
            supplier_slug: `pdr-${RUN}`, po_date: PREVIOUS_MONTH_DATE, destination_warehouse_slug: `pdr-${RUN}`,
            items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 10, manual_qty: 10, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] }],
        }, system, undefined, ACTOR);
        await completeDraftForGate(created.slug);

        const res = await post(orderToken, created.slug, "submit", keyed(1));

        expect(res.status).toBe(200);
    });

    test("200 for an RM without an FG pair when an FG warehouse exists: the PO has no destination check (BR7)", async () => {
        const slug = await draft();
        const fgWarehouse = await prisma.warehouse.update({ where: { slug: `pdr-${RUN}` }, data: { type: ["FINISH_GOODS"] } });

        const res = await post(orderToken, slug, "submit", keyed(1));

        expect(fgWarehouse.type).toEqual(["FINISH_GOODS"]);
        expect(res.status).toBe(200);
    });

    test("409 PURCHASE_ORDER_NUMBER_EXHAUSTED when the POL sequence of the PO date has no free value (flag off)", async () => {
        const slug = await draft();
        setFlag(false);

        await withExhaustedPoSequence(slug, async () => {
            const res = await post(publishToken, slug, "submit", keyed(1));

            expect(res.status).toBe(409);
            expect(await res.json()).toMatchObject({ code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", message: GENERAL_EXHAUSTED });
            expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true, po_number: true } }))
                .toEqual({ status: "DRAFT", po_number: null });
        });
    });

    test("AC22: flag off, order without publish is 403 and the PO stays DRAFT; with publish 200 ORDERED", async () => {
        const slug = await draft();
        setFlag(false);

        const denied = await post(orderToken, slug, "submit", keyed(1));
        expect(denied.status).toBe(403);
        expect(await denied.json()).toMatchObject({ code: "FORBIDDEN" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("DRAFT");

        const published = await post(publishToken, slug, "submit", keyed(1));
        expect(published.status).toBe(200);
        expect(envelope.parse(await published.json()).data).toMatchObject({ status: "ORDERED", published_without_approval: true });
    });
});

describe("POST /:slug/approve (AC20)", () => {
    test("401 without a token", async () => {
        expect((await post(null, await draft(), "approve", keyed(2))).status).toBe(401);
    });

    test("403 without the approve key", async () => {
        expect((await post(orderToken, await draft(), "approve", keyed(2))).status).toBe(403);
    });

    test("400 VALIDATION_ERROR without idempotency_key", async () => {
        const res = await post(approveToken, await draft(), "approve", { expected_version: 2 });

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    });

    test("200 ORDERED with one activity log; a replay is 200 and writes no second log", async () => {
        const slug = await draft();
        const body = keyed(await pendingVersion(slug));

        const first = await post(approveToken, slug, "approve", body);
        const replay = await post(approveToken, slug, "approve", body);

        expect(first.status).toBe(200);
        expect(replay.status).toBe(200);
        const firstData = envelope.parse(await first.json()).data;
        expect(firstData.status).toBe("ORDERED");
        expect(envelope.parse(await replay.json()).data.po_number).toBe(firstData.po_number);
        expect(await activityCount(APPROVER)).toBe(1);
    });

    test("409 IDEMPOTENCY_CONFLICT for the same key with another payload", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);
        const key = crypto.randomUUID();
        await post(approveToken, slug, "approve", { expected_version: version, idempotency_key: key });

        const res = await post(approveToken, slug, "approve", { expected_version: version + 1, idempotency_key: key });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });

    test("422 PO_INCOMPLETE for a pending PO that became incomplete", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);
        await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po: { slug } }, data: { amount: 1 } });

        const res = await post(approveToken, slug, "approve", keyed(version));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "PO_INCOMPLETE" });
    });

    test("404 NOT_FOUND for an unknown slug", async () => {
        expect((await post(approveToken, `missing-${RUN}`, "approve", keyed(2))).status).toBe(404);
    });

    test("403 FORBIDDEN with an approve key of another category", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);

        expect((await post(await staff(["purchase:po:import:approve"], APPROVER), slug, "approve", keyed(version))).status).toBe(403);
    });

    test("409 STALE_PURCHASE_ORDER_VERSION for another version", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);

        const res = await post(approveToken, slug, "approve", keyed(version + 3));

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "STALE_PURCHASE_ORDER_VERSION" });
    });

    test("409 PURCHASE_ORDER_INVALID_STATUS for a DRAFT", async () => {
        const res = await post(approveToken, await draft(), "approve", keyed(1));

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "PURCHASE_ORDER_INVALID_STATUS" });
    });

    test("409 WORK_ORDER_ALLOCATION_OVERFLOW when the WO quantity dropped below the allocation", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);
        await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { quantity: 50 } });

        const res = await post(approveToken, slug, "approve", keyed(version));

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
    });

    test("422 VALIDATION_ERROR when a WO of the PO is not APPROVED", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);
        await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { status: "DRAFT" } });

        const res = await post(approveToken, slug, "approve", keyed(version));

        expect(res.status).toBe(422);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    });

    test("200 for an RM without an FG pair when an FG warehouse exists: the PO has no destination check (BR7)", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);
        await prisma.warehouse.update({ where: { slug: `pdr-${RUN}` }, data: { type: ["FINISH_GOODS"] } });

        const res = await post(approveToken, slug, "approve", keyed(version));

        expect(res.status).toBe(200);
    });

    test("200 when another account of the submitter's Position holds the approve key (F1, BR11: no hierarchy)", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);
        // Two different accounts of the same Position: the submitter is the ranked staff account, the approver is a peer.
        const peer = `peer-${RUN}@test.local`;
        const staffAccount = await prisma.account.findUniqueOrThrow({ where: { email: "staff@test.local" }, select: { role_id: true } });
        await prisma.account.create({ data: { email: peer, password: "dummy-not-used-in-token-tests", status: "ACTIVE", role_id: staffAccount.role_id } });
        try {
            await prisma.purchaseApproval.updateMany({ where: { purchase_order: { slug } }, data: { submitted_by: "staff@test.local" } });

            const res = await post(await staff(["purchase:po:local:approve"], peer), slug, "approve", keyed(version));

            expect(res.status).toBe(200);
        } finally {
            await prisma.account.deleteMany({ where: { email: peer } });
        }
    });

    test("403 FORBIDDEN when the approver submitted the PO (SoD)", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);

        const res = await post(await staff(["purchase:po:local:approve"], ACTOR), slug, "approve", keyed(version));

        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ code: "FORBIDDEN" });
    });

    test("409 PURCHASE_ORDER_NUMBER_EXHAUSTED when the POL sequence of the PO date has no free value", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);

        await withExhaustedPoSequence(slug, async () => {
            const res = await post(superToken, slug, "approve", keyed(version));

            expect(res.status).toBe(409);
            expect(await res.json()).toMatchObject({ code: "PURCHASE_ORDER_NUMBER_EXHAUSTED", message: GENERAL_EXHAUSTED });
            expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { status: true, po_number: true } }))
                .toEqual({ status: "PENDING_APPROVAL", po_number: null });
        });
    });
});

// T8: policy revision on submit (BR17-BR19). AC17, AC24, AC31, AB3, AB6.
describe("POST /:slug/submit with a policy revision", () => {
    const persistPolicy = (enabled: boolean, revision: number) =>
        prisma.purchaseOrderApprovalPolicy.create({ data: { id: 1, po_approval_enabled: enabled, revision } });

    test("409 STALE_PURCHASE_APPROVAL_POLICY_REVISION on a stale revision: draft kept, no activity log", async () => {
        const slug = await draft();
        await persistPolicy(false, 1);
        const before = await activityCount(ACTOR);

        const res = await post(publishToken, slug, "submit", { ...keyed(1), expected_policy_revision: "inherited:enabled" });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("DRAFT");
        expect(await activityCount(ACTOR)).toBe(before);
    });

    test("409 for a missing revision once a policy row exists", async () => {
        const slug = await draft();
        await persistPolicy(true, 1);

        const res = await post(publishToken, slug, "submit", keyed(1));

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "STALE_PURCHASE_APPROVAL_POLICY_REVISION" });
    });

    test("400 for a malformed revision", async () => {
        const slug = await draft();

        const res = await post(publishToken, slug, "submit", { ...keyed(1), expected_policy_revision: "latest" });

        expect(res.status).toBe(400);
    });

    test("200 with the current revision publishes in the persisted disabled mode (AC11)", async () => {
        const slug = await draft();
        await persistPolicy(false, 4);

        const res = await post(publishToken, slug, "submit", { ...keyed(1), expected_policy_revision: "persisted:4" });

        expect(res.status).toBe(200);
        expect(envelope.parse(await res.json()).data.status).toBe("ORDERED");
    });

    test("403 for order without publish in the persisted disabled mode; the draft stays (AC12, AC32)", async () => {
        const slug = await draft();
        await persistPolicy(false, 1);

        const res = await post(orderToken, slug, "submit", { ...keyed(1), expected_policy_revision: "persisted:1" });

        expect(res.status).toBe(403);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("DRAFT");
    });

    test("an exact replay after a policy change returns 200 and writes no second log", async () => {
        const slug = await draft();
        const body = { ...keyed(1), expected_policy_revision: "inherited:enabled" };
        expect((await post(orderToken, slug, "submit", body)).status).toBe(200);
        await persistPolicy(false, 1);
        const before = await activityCount(ACTOR);

        // The replay is the first request again: JSON, with no document, though the setting is off now.
        const replay = await app.request(`/api/app/purchase/po/${slug}/submit`, await submitRequestInit(orderToken, body, "json"));

        expect(replay.status).toBe(200);
        expect(envelope.parse(await replay.json()).data.status).toBe("PENDING_APPROVAL");
        expect(await activityCount(ACTOR)).toBe(before);
    });
});

describe("POST /:slug/approve after the mode turns off (AC17, BR13, BR17)", () => {
    test("an eligible approver still decides a pending PO", async () => {
        const slug = await draft();
        const version = await pendingVersion(slug);
        await prisma.purchaseOrderApprovalPolicy.create({ data: { id: 1, po_approval_enabled: false, revision: 1 } });

        const res = await post(approveToken, slug, "approve", keyed(version));

        expect(res.status).toBe(200);
        expect(envelope.parse(await res.json()).data.status).toBe("ORDERED");
    });
});
