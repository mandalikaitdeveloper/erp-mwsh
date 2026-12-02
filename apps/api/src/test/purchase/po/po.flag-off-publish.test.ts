import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { createDraft, listApprovals } from "../../../modules/application/purchase/po/po.service.js";
import { approvePurchaseOrder, submitPurchaseOrder } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { amendPurchaseOrder } from "../../../modules/application/purchase/po/amend/amend.service.js";
import type { RequestUser } from "../../../types/index.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { completeDraftForGate } from "./po-gate.fixture.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// T7: flag-off publish (BR3, BR4, BR16) and decision idempotency (BR13, T08).
// AC4, AC5, AC16, AC22, AC23, AC29 (service), AC31, AB7.

const RUN = Date.now().toString(36).slice(-6);
const RM_ID = `rm-fop-${RUN}`;
const CODE = `FOP${RUN}`;
const CREATOR = "fop-creator@test.local";
const SUBMITTER = "fop-submitter@test.local";
const APPROVER = "approver@test.local";
const setFlag = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = enabled;
};
const actor = (perms: string[], email = SUBMITTER): RequestUser => ({ id: crypto.randomUUID(), role: "staff", perms, email, is_system: false });
const submitter = actor(["purchase:po:local:order", "purchase:po:local:publish"]);
const approver: RequestUser = { id: crypto.randomUUID(), role: "staff", perms: ["purchase:po:local:approve"], email: APPROVER, is_system: false };
const system: RequestUser = { id: "system", role: "staff", perms: [], email: CREATOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
// po-number-format BR3: the sequence period of a POL or POI number is the PO date (YYYYMMDD).
const FIXED_DAY = FIXED_NOW.toISOString().slice(0, 10).replaceAll("-", "");
let workOrderId = 0;
const hiddenJpy: Array<{ id: string; jpy_sell: unknown }> = [];

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: { startsWith: CODE } } }, select: { id: true } });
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
    await prisma.purchaseOrderApprovalPolicyChange.deleteMany();
    await prisma.purchaseOrderApprovalPolicy.deleteMany();
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    await prisma.supplier.deleteMany({ where: { code: { startsWith: CODE } } });
    await prisma.warehouse.deleteMany({ where: { slug: `fop-${RUN}` } });
    // po-number-format BR3: every test starts at the first value of its day, so an exact number is assertable.
    await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: { in: ["POL", "POI"] }, period_key: { in: [FIXED_DAY, "20261204"] } } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(() => { setSystemTime(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    setFlag(true);
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `fop-${RUN}`, name: `FOP ${RUN}`, source: "LOCAL", currency: "IDR" } });
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: RM_ID, name: RM_ID, is_others: false } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    workOrderId = (await prisma.rMWorkOrder.create({ data: { rm_id: RM_ID, month: BUSINESS_MONTH, year: BUSINESS_YEAR, quantity: 100, status: "APPROVED", approved_by: CREATOR, approved_at: new Date(), created_by: CREATOR } })).id;
    await releaseUnitsOf([workOrderId]);
    await prisma.warehouse.create({ data: { slug: `fop-${RUN}`, name: `FOP ${RUN}`, type: ["RAW_MATERIAL"], updated_by: CREATOR } });
});
afterEach(async () => {
    setFlag(true);
    for (const row of hiddenJpy.splice(0)) await prisma.exchangeRateHistory.update({ where: { id: row.id }, data: { jpy_sell: row.jpy_sell as number } });
    await cleanup();
});

/** A DRAFT of 100 against the WO of 100 that passes the gate. */
async function completeDraft(supplierSlug = `fop-${RUN}`, extra: Record<string, unknown> = {}): Promise<string> {
    const draft = await createDraft({
        supplier_slug: supplierSlug, po_date: FIXED_NOW, destination_warehouse_slug: `fop-${RUN}`,
        items: [{ rm_slug: RM_ID, ordered_qty: 100, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 100 }] }],
        ...extra,
    } as never, system, undefined, CREATOR);
    await completeDraftForGate(draft.slug);
    return draft.slug;
}
// T18: the key is required (BR13); a call that names no key sends a fresh one, as one dialog open does.
const submit = (slug: string, version: number, key: string = crypto.randomUUID(), by: RequestUser = submitter) =>
    submitPurchaseOrder(slug, { expected_version: version, idempotency_key: key }, by, by.email);
const approve = (slug: string, version: number, key: string = crypto.randomUUID(), by: RequestUser = approver) =>
    approvePurchaseOrder(slug, { expected_version: version, idempotency_key: key }, by, by.email);
// The frozen clock (N5) gives both change rows of one call the same created_at, so the version each
// row records orders them: the submit row (version + 1) comes before the approve row (version + 2).
const versionOf = (row: { after: unknown }): number => {
    const version = (row.after as { version?: unknown }).version;
    if (typeof version !== "number") throw new Error(`change row without after.version: ${JSON.stringify(row.after)}`);
    return version;
};
const changeTypes = async (slug: string): Promise<string[]> =>
    (await prisma.purchaseOrderChange.findMany({ where: { po: { slug } }, select: { type: true, after: true } }))
        .sort((left, right) => versionOf(left) - versionOf(right))
        .map((row) => row.type);
const decisionRows = (slug: string) => prisma.purchaseOrderDecisionRequest.findMany({ where: { po: { slug } } });
// AC57, AC58: one effect gives exactly one registry row and moves the sequence of the day once.
const numberEffects = async (slug: string) => ({
    registry: await prisma.purchaseOrderNumber.count({ where: { po: { slug } } }),
    lastValue: (await prisma.purchaseOrderNumberSequence.findUnique({ where: { prefix_period_key: { prefix: "POL", period_key: FIXED_DAY } } }))?.last_value ?? null,
});

describe("AC4 / AC29: submit with the flag off publishes the PO", () => {
    test("a complete DRAFT becomes ORDERED with a PO number and an auto-published approval row", async () => {
        const slug = await completeDraft();
        setFlag(false);

        const { data, replayed } = await submit(slug, 1, crypto.randomUUID());

        expect(replayed).toBe(false);
        expect(data.status).toBe("ORDERED");
        expect(data.po_number).toBe(`POL${FIXED_DAY}001`);
        expect(data.published_without_approval).toBe(true);
        const approval = await prisma.purchaseApproval.findFirstOrThrow({ where: { purchase_order: { slug } } });
        expect(approval).toMatchObject({ auto_published: true, decision: "APPROVED", decided_by: SUBMITTER, submitted_by: SUBMITTER });
        expect(approval.decided_at).not.toBeNull();
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
        const inbox = await listApprovals({}, { ...approver, is_system: true });
        expect(inbox.items.map((po) => po.slug)).not.toContain(slug);
    });

    test("with the flag on, submit still stops at PENDING_APPROVAL", async () => {
        const slug = await completeDraft();

        const { data } = await submit(slug, 1, crypto.randomUUID());

        expect(data.status).toBe("PENDING_APPROVAL");
        expect(data.published_without_approval).toBe(false);
    });

    test("AC19 (po-number-format AC5): the first flag-off submit dated 2026-12-04 gives ORDERED with POL20261204001", async () => {
        const decemberWorkOrder = await prisma.rMWorkOrder.create({
            data: { rm_id: RM_ID, month: 12, year: 2026, quantity: 100, status: "APPROVED", approved_by: CREATOR, approved_at: new Date(), created_by: CREATOR },
        });
        await releaseUnitsOf([decemberWorkOrder.id]);
        const slug = await completeDraft(`fop-${RUN}`, {
            po_date: new Date("2026-12-04T00:00:00.000Z"),
            items: [{ rm_slug: RM_ID, ordered_qty: 100, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: decemberWorkOrder.id, allocated_qty: 100 }] }],
        });
        setFlag(false);

        const { data } = await submit(slug, 1, crypto.randomUUID());

        expect(data.status).toBe("ORDERED");
        expect(data.po_number).toBe("POL20261204001");
        expect(data.po_number).toHaveLength(14);
    });
});

describe("AC5 / BR4: a PO pending when the flag turns off", () => {
    test("stays decidable; an eligible approver approves it to ORDERED", async () => {
        const slug = await completeDraft();
        const pending = (await submit(slug, 1)).data;
        setFlag(false);

        const { data } = await approve(slug, pending.version, crypto.randomUUID());

        expect(data.status).toBe("ORDERED");
        expect(data.published_without_approval).toBe(false);
    });
});

describe("AC22 / BR16: the publish key", () => {
    test("with the flag off, order without publish is 403 and the PO stays DRAFT; with publish it is ORDERED", async () => {
        const slug = await completeDraft();
        setFlag(false);

        await expect(submit(slug, 1, crypto.randomUUID(), actor(["purchase:po:local:order"]))).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status).toBe("DRAFT");

        expect((await submit(slug, 1, crypto.randomUUID())).data.status).toBe("ORDERED");
    });

    test("with the flag on, publish is not needed", async () => {
        const slug = await completeDraft();

        const { data } = await submit(slug, 1, crypto.randomUUID(), actor(["purchase:po:local:order"]));

        expect(data.status).toBe("PENDING_APPROVAL");
    });
});

describe("AC23: decision request rows for actors with UUID ids", () => {
    test("submit and approve each store one row with a scope of at most 84 characters", async () => {
        const slug = await completeDraft();
        const pending = (await submit(slug, 1, crypto.randomUUID())).data;
        await approve(slug, pending.version, crypto.randomUUID());

        const rows = await decisionRows(slug);

        expect(rows).toHaveLength(2);
        expect(rows.map((row) => row.idempotency_scope.split(":")[2]).sort()).toEqual(["approve", "submit"]);
        for (const row of rows) expect(row.idempotency_scope.length).toBeLessThanOrEqual(84);
    });
});

describe("AC31: a non-IDR draft with a negotiated rate and no master snapshot", () => {
    async function jpyDraft(): Promise<string> {
        const supplier = await prisma.supplier.create({ data: { code: `${CODE}J`, slug: `fop-${RUN}-jpy`, name: `FOP JPY ${RUN}`, source: "IMPORT", currency: "JPY" } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
        const slug = await completeDraft(supplier.slug, { exchange_rate: 105, exchange_rate_date: FIXED_NOW });
        // Serial suite: hide every JPY master rate; afterEach restores them.
        const saved = await prisma.exchangeRateHistory.findMany({ where: { jpy_sell: { not: null } }, select: { id: true, jpy_sell: true } });
        hiddenJpy.push(...saved);
        await prisma.exchangeRateHistory.updateMany({ where: { id: { in: saved.map((row) => row.id) } }, data: { jpy_sell: null } });
        return slug;
    }
    const importSubmitter = actor(["purchase:po:import:order", "purchase:po:import:publish"]);
    const importApprover: RequestUser = { ...approver, perms: ["purchase:po:import:approve"] };

    test("flag-off submit orders it with exchange_rate_history_id null", async () => {
        const slug = await jpyDraft();
        setFlag(false);

        const { data } = await submit(slug, 1, crypto.randomUUID(), importSubmitter);

        expect(data.status).toBe("ORDERED");
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).exchange_rate_history_id).toBeNull();
    });

    test("approve of the same PO pending orders it with exchange_rate_history_id null", async () => {
        const slug = await jpyDraft();
        const pending = (await submit(slug, 1, undefined, importSubmitter)).data;

        const { data } = await approve(slug, pending.version, crypto.randomUUID(), importApprover);

        expect(data.status).toBe("ORDERED");
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).exchange_rate_history_id).toBeNull();
    });
});

describe("AC16: submit idempotency (BR13)", () => {
    test("a replay returns the first ORDERED response with replayed true and no second change row", async () => {
        const slug = await completeDraft();
        setFlag(false);
        const key = crypto.randomUUID();
        const first = await submit(slug, 1, key);

        const second = await submit(slug, 1, key);

        expect(second.replayed).toBe(true);
        expect(second.data).toMatchObject({ status: "ORDERED", po_number: first.data.po_number, version: first.data.version });
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
        expect(await decisionRows(slug)).toHaveLength(1);
    });

    test("the same key with another payload returns 409 IDEMPOTENCY_CONFLICT", async () => {
        const slug = await completeDraft();
        setFlag(false);
        const key = crypto.randomUUID();
        await submit(slug, 1, key);

        await expect(submit(slug, 2, key)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("two parallel calls with one key give one effect and the same response", async () => {
        const slug = await completeDraft();
        setFlag(false);
        const key = crypto.randomUUID();

        const results = await Promise.all([submit(slug, 1, key), submit(slug, 1, key)]);

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(results[0]?.data.po_number).toBe(results[1]?.data.po_number ?? "");
        expect(results[0]?.data.po_number).toBe(`POL${FIXED_DAY}001`);
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
        expect(await numberEffects(slug)).toEqual({ registry: 1, lastValue: 1 });
    });

    test("a replay after a later amend still returns the first response", async () => {
        const slug = await completeDraft();
        setFlag(false);
        const key = crypto.randomUUID();
        const first = await submit(slug, 1, key);
        await amendPurchaseOrder(slug, { expected_version: first.data.version, reason: "Jadwal kirim", expected_delivery_date: "2027-01-15", idempotency_key: crypto.randomUUID() }, system, CREATOR);

        const replay = await submit(slug, 1, key);

        expect(replay.replayed).toBe(true);
        expect(replay.data.version).toBe(first.data.version);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).version).toBe(first.data.version + 1);
    });

    test("the same key from another actor is a new request and fails on the status guard", async () => {
        const slug = await completeDraft();
        setFlag(false);
        const key = crypto.randomUUID();
        await submit(slug, 1, key);

        await expect(submit(slug, 1, key, actor(["purchase:po:local:order", "purchase:po:local:publish"]))).rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_INVALID_STATUS" });
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
        expect(await numberEffects(slug)).toEqual({ registry: 1, lastValue: 1 });
    });

    test("AB7: two parallel submits with different keys give one ORDERED and one 409 PURCHASE_ORDER_INVALID_STATUS", async () => {
        const slug = await completeDraft();
        setFlag(false);

        const results = await Promise.allSettled([submit(slug, 1, crypto.randomUUID()), submit(slug, 1, crypto.randomUUID())]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.find((result) => result.status === "rejected");
        expect(rejected?.status === "rejected" ? rejected.reason : null).toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_INVALID_STATUS" });
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
    });
});

describe("AC16: approve idempotency (BR13)", () => {
    async function pendingPo(): Promise<{ slug: string; version: number }> {
        const slug = await completeDraft();
        return { slug, version: (await submit(slug, 1)).data.version };
    }

    test("a replay returns the first response with replayed true and no second change row", async () => {
        const { slug, version } = await pendingPo();
        const key = crypto.randomUUID();
        const first = await approve(slug, version, key);

        const second = await approve(slug, version, key);

        expect(second.replayed).toBe(true);
        expect(second.data).toMatchObject({ status: "ORDERED", po_number: first.data.po_number, version: first.data.version });
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
    });

    test("the same key with another payload returns 409 IDEMPOTENCY_CONFLICT", async () => {
        const { slug, version } = await pendingPo();
        const key = crypto.randomUUID();
        await approve(slug, version, key);

        await expect(approve(slug, version + 1, key)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("two parallel calls with one key give one effect", async () => {
        const { slug, version } = await pendingPo();
        const key = crypto.randomUUID();

        const results = await Promise.all([approve(slug, version, key), approve(slug, version, key)]);

        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(results[0]?.data.po_number).toBe(results[1]?.data.po_number ?? "");
        expect(results[0]?.data.po_number).toBe(`POL${FIXED_DAY}001`);
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
        expect(await numberEffects(slug)).toEqual({ registry: 1, lastValue: 1 });
    });

    test("the same key from another actor fails on the status guard with no second effect", async () => {
        const { slug, version } = await pendingPo();
        const key = crypto.randomUUID();
        await approve(slug, version, key);

        await expect(approve(slug, version, key, { ...approver, id: crypto.randomUUID() })).rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_INVALID_STATUS" });
        expect(await changeTypes(slug)).toEqual(["SUBMITTED", "APPROVED"]);
        expect(await numberEffects(slug)).toEqual({ registry: 1, lastValue: 1 });
    });
});

describe("AC11 / AC23: the persisted policy overrides the deployment flag (BR18)", () => {
    const persistPolicy = (enabled: boolean) => prisma.purchaseOrderApprovalPolicy.create({ data: { id: 1, po_approval_enabled: enabled, revision: 1 } });
    const submitAt = (slug: string, revision: string, by: RequestUser = submitter) =>
        submitPurchaseOrder(slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), expected_policy_revision: revision } as never, by, by.email);

    test("a persisted disabled mode publishes while the deployment flag is on", async () => {
        const slug = await completeDraft();
        await persistPolicy(false);
        setFlag(true);

        expect((await submitAt(slug, "persisted:1")).data.status).toBe("ORDERED");
    });

    test("a persisted enabled mode stops at pending approval while the deployment flag is off", async () => {
        const slug = await completeDraft();
        await persistPolicy(true);
        setFlag(false);

        expect((await submitAt(slug, "persisted:1")).data.status).toBe("PENDING_APPROVAL");
    });

    test("a pending PO stays decidable after the persisted mode turns off (BR17)", async () => {
        const slug = await completeDraft();
        const pending = (await submit(slug, 1)).data;
        await persistPolicy(false);

        expect((await approve(slug, pending.version)).data.status).toBe("ORDERED");
    });
});
