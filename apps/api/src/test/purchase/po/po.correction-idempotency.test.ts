import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { requestPurchaseOrderCorrection } from "../../../modules/application/purchase/po/approval/approval.service.js";
import type { RequestUser } from "../../../types/index.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import { completeDraftForGate } from "./po-gate.fixture.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// T17 (amendment 2026-11-22, S11, T08): POST /:slug/request-correction replays by idempotency_key.
// The scope is the PO, the action, and the actor; a replay returns the first response and writes nothing.

const RUN = Date.now().toString(36).slice(-6);
const RM_ID = `rm-pci-${RUN}`;
const CODE = `PCI${RUN}`;
const ACTOR = "pci-staff@test.local";
const APPROVER = "pci-approver@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
const approver: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:approve"], email: APPROVER, is_system: false };
const otherActor: RequestUser = { id: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], email: "pci-other@test.local", is_system: true };
const envelope = z.object({ status: z.literal("success"), data: ResponsePurchaseOrderSchema });
const staff = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });
let workOrderId = 0;
let orderToken = "";
let approveToken = "";

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    await prisma.supplier.deleteMany({ where: { code: CODE } });
    await prisma.warehouse.deleteMany({ where: { slug: `pci-${RUN}` } });
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, APPROVER] } } });
    await prisma.purchaseOrderApprovalPolicyChange.deleteMany();
    await prisma.purchaseOrderApprovalPolicy.deleteMany();
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
beforeAll(async () => {
    orderToken = await staff(["purchase:po:local:read", "purchase:po:local:order"], ACTOR);
    approveToken = await staff(["purchase:po:local:approve"], APPROVER);
});
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = true;
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `pci-${RUN}`, name: `PCI ${RUN}`, source: "LOCAL", currency: "IDR" } });
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: RM_ID, name: RM_ID, is_others: false } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    workOrderId = (await prisma.rMWorkOrder.create({ data: { rm_id: RM_ID, month: BUSINESS_MONTH, year: BUSINESS_YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } })).id;
    await releaseUnitsOf([workOrderId]);
    await prisma.warehouse.create({ data: { slug: `pci-${RUN}`, name: `PCI ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
});
afterEach(cleanup);
afterAll(() => { setSystemTime(); });

/** A PO in PENDING_APPROVAL at version 2, submitted by ACTOR. */
async function pendingPo(): Promise<string> {
    const created = await createDraft({
        supplier_slug: `pci-${RUN}`, po_date: FIXED_NOW, destination_warehouse_slug: `pci-${RUN}`,
        items: [{ rm_slug: RM_ID, ordered_qty: 100, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 100 }] }],
    }, system, undefined, ACTOR);
    await completeDraftForGate(created.slug);
    const res = await app.request(`/api/app/purchase/po/${created.slug}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${orderToken}` },
        body: JSON.stringify({ expected_version: 1, idempotency_key: crypto.randomUUID() }),
    });
    expect(res.status).toBe(200);
    return created.slug;
}
const post = (slug: string, body: Record<string, unknown>) =>
    app.request(`/api/app/purchase/po/${slug}/request-correction`, {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${approveToken}` },
        body: JSON.stringify(body),
    });
const correct = (slug: string, key: string, reason = "Perlu revisi", actor: RequestUser = approver) =>
    requestPurchaseOrderCorrection(slug, { expected_version: 2, reason, idempotency_key: key }, actor, actor.email);
const effects = async (slug: string) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, status: true, version: true } });
    return {
        status: po.status,
        version: po.version,
        decisions: await prisma.purchaseApproval.count({ where: { purchase_order_id: po.id, decision: "CORRECTION_REQUESTED" } }),
        changes: await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: "CORRECTION_REQUESTED" } }),
        keys: await prisma.purchaseOrderDecisionRequest.count({ where: { po_id: po.id, idempotency_scope: { contains: ":request_correction:" } } }),
    };
};
const activityCount = () => prisma.loggingActivity.count({ where: { email: APPROVER } });

describe("request correction idempotency (S11, T08)", () => {
    test("a replay with the same key and payload returns the first result with replayed true and one effect", async () => {
        const slug = await pendingPo();
        const key = crypto.randomUUID();

        const first = await correct(slug, key);
        const replay = await correct(slug, key);

        expect(first.replayed).toBe(false);
        expect(replay.replayed).toBe(true);
        expect(replay.data).toEqual(first.data);
        expect(first.data.status).toBe("DRAFT");
        // The key is stored in the same transaction: one decision, one change row, one key row.
        expect(await effects(slug)).toEqual({ status: "DRAFT", version: 3, decisions: 1, changes: 1, keys: 1 });
    });

    test("the route answers 200 with the same body on a replay and writes one activity row", async () => {
        const slug = await pendingPo();
        const body = { expected_version: 2, reason: "Perlu revisi", idempotency_key: crypto.randomUUID() };

        const first = await post(slug, body);
        const replay = await post(slug, body);

        expect(first.status).toBe(200);
        expect(replay.status).toBe(200);
        expect(envelope.parse(await replay.json()).data).toEqual(envelope.parse(await first.json()).data);
        expect(await activityCount()).toBe(1);
        expect((await effects(slug)).decisions).toBe(1);
    });

    test("409 IDEMPOTENCY_CONFLICT for the same key with another payload; nothing else changes", async () => {
        const slug = await pendingPo();
        const key = crypto.randomUUID();
        await correct(slug, key, "Perlu revisi");

        await expect(correct(slug, key, "Alasan lain")).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });

        expect(await effects(slug)).toEqual({ status: "DRAFT", version: 3, decisions: 1, changes: 1, keys: 1 });
    });

    test("409 IDEMPOTENCY_CONFLICT through the route for the same key with a changed correction list", async () => {
        const slug = await pendingPo();
        const key = crypto.randomUUID();
        await post(slug, { expected_version: 2, reason: "Perlu revisi", idempotency_key: key });

        const res = await post(slug, { expected_version: 2, reason: "Perlu revisi", idempotency_key: key, corrections: [{ scope: "PO_ITEM", rm_slug: RM_ID, field: "ordered_qty", suggested_value: 50 }] });

        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
        expect(await activityCount()).toBe(1);
    });

    test("the same key in parallel has one effect", async () => {
        const slug = await pendingPo();
        const key = crypto.randomUUID();

        const results = await Promise.all([correct(slug, key), correct(slug, key), correct(slug, key)]);

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(results.filter((result) => result.replayed)).toHaveLength(2);
        expect(await effects(slug)).toEqual({ status: "DRAFT", version: 3, decisions: 1, changes: 1, keys: 1 });
    });

    test("the same key from another actor is not a replay (the scope has the actor)", async () => {
        const slug = await pendingPo();
        const key = crypto.randomUUID();
        await correct(slug, key);

        // The first correction made the PO a DRAFT, so the other actor's call meets the status rule, not the stored response.
        await expect(correct(slug, key, "Perlu revisi", otherActor)).rejects.toMatchObject({ statusCode: 422, message: "Hanya PO pending approval yang dapat dikoreksi" });

        expect(await effects(slug)).toEqual({ status: "DRAFT", version: 3, decisions: 1, changes: 1, keys: 1 });
    });

    test("400 VALIDATION_ERROR without idempotency_key; nothing changes", async () => {
        const slug = await pendingPo();

        const res = await post(slug, { expected_version: 2, reason: "Perlu revisi" });

        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
        expect(await effects(slug)).toEqual({ status: "PENDING_APPROVAL", version: 2, decisions: 0, changes: 0, keys: 0 });
        expect(await activityCount()).toBe(0);
    });
});
