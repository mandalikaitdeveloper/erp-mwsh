import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { createDraft } from "../../../modules/application/purchase/po/po.service.js";
import { updateApprovalPolicy } from "../../../modules/application/purchase/po/settings/settings.service.js";
import { takeExclusivePolicyLock, takeSharedPolicyLock } from "../../../modules/application/purchase/internal/purchase-approval-policy.shared.js";
import { PURCHASE_APPROVAL_POLICY_CONFLICT_CODE } from "@erp/shared/purchase/po/settings.schema";
import type { RequestUser } from "../../../types/index.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { submitPurchaseOrder as submitWithoutDocument } from "../../../modules/application/purchase/po/approval/approval.service.js";
import { completeDraftForGate, submitWithFixtureDocument as submitPurchaseOrder } from "./po-gate.fixture.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";

// T8: submit reads the effective policy under the shared policy lock (BR17-BR19, D12, D14).
// AC9-AC12, AC22-AC24, AC31, AC32, AB3, AB6.

const RUN = Date.now().toString(36).slice(-6);
const fixture = poItemFixture(`PAP${RUN}-`);
let rm: PoItemRef;
const CODE = `PAP${RUN}`;
const CREATOR = "pap-creator@test.local";
const SUBMITTER = "pap-submitter@test.local";
const MANAGER = "pap-manager@test.local";
const setFlag = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = enabled;
};
const setWrites = (enabled: boolean): void => {
    (env as { PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED: boolean }).PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED = enabled;
};
const actor = (perms: string[], email = SUBMITTER): RequestUser => ({ id: crypto.randomUUID(), role: "staff", perms, email, is_system: false });
const publisher = actor(["purchase:po:local:order", "purchase:po:local:publish"]);
const orderOnly = actor(["purchase:po:local:order"]);
const manager = actor(["system:settings:manage"], MANAGER);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: CREATOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
let workOrderId = 0;

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: CODE } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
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
    await prisma.warehouse.deleteMany({ where: { slug: `pap-${RUN}` } });
    await prisma.purchaseOrderApprovalPolicyChange.deleteMany();
    await prisma.purchaseOrderApprovalPolicy.deleteMany();
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(() => { setSystemTime(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    setFlag(true);
    setWrites(true);
    const supplier = await prisma.supplier.create({ data: { code: CODE, slug: `pap-${RUN}`, name: `PAP ${RUN}`, source: "LOCAL", currency: "IDR" } });
    rm = await fixture.createItem(`PAP${RUN}-RM`);
    await fixture.linkSupplier(rm.id, supplier.id, 1000);
    workOrderId = (await fixture.createWorkOrder(rm.id, BUSINESS_MONTH, BUSINESS_YEAR, 100)).id;
    await prisma.warehouse.create({ data: { slug: `pap-${RUN}`, name: `PAP ${RUN}`, type: ["RAW_MATERIAL"], updated_by: CREATOR } });
});
afterEach(async () => {
    setFlag(true);
    setWrites(false);
    await cleanup();
});

async function completeDraft(): Promise<string> {
    const draft = await createDraft({
        supplier_slug: `pap-${RUN}`, po_date: FIXED_NOW, destination_warehouse_slug: `pap-${RUN}`,
        items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 100, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 100 }] }],
    } as never, system, undefined, CREATOR);
    await completeDraftForGate(draft.slug);
    return draft.slug;
}
const submit = (slug: string, key: string, policyRevision?: string, by: RequestUser = publisher, version = 1) =>
    submitPurchaseOrder(slug, { expected_version: version, idempotency_key: key, ...(policyRevision ? { expected_policy_revision: policyRevision } : {}) } as never, by, by.email);
// A replay sends the first request again: no document, though the setting changed after it (BR13).
const resubmit = (slug: string, key: string, policyRevision?: string) =>
    submitWithoutDocument(slug, { expected_version: 1, idempotency_key: key, ...(policyRevision ? { expected_policy_revision: policyRevision } : {}) } as never, publisher, publisher.email);
const changeMode = (enabled: boolean, revision: string) =>
    updateApprovalPolicy({ po_approval_enabled: enabled, expected_revision: revision, reason: "Uji" } as never, manager);
const state = async (slug: string) => {
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug }, select: { id: true, status: true, version: true } });
    return {
        status: po.status, version: po.version,
        decisions: await prisma.purchaseOrderDecisionRequest.count({ where: { po_id: po.id } }),
        approvals: await prisma.purchaseApproval.count({ where: { purchase_order_id: po.id } }),
        // The submit and approve rows only: the draft save rows (DRAFT_*, BR13) exist from the create.
        changes: await prisma.purchaseOrderChange.count({ where: { po_id: po.id, type: { notIn: ["DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED"] } } }),
    };
};
const untouched = { status: "DRAFT" as const, version: 1, decisions: 0, approvals: 0, changes: 0 };
const sleep = (ms: number) => new Promise<"pending">((resolve) => setTimeout(() => resolve("pending"), ms));

describe("stale policy revision, both directions (AC24, AC31, AB6)", () => {
    // AC24: the buyer saw "Ajukan" (approval on); approval is now off; the old confirmation has no effect.
    test("a revision from the enabled mode is rejected after the mode turns off; the draft stays", async () => {
        const slug = await completeDraft();
        await changeMode(false, "inherited:enabled");

        await expect(submit(slug, crypto.randomUUID(), "inherited:enabled")).rejects.toMatchObject({ statusCode: 409, code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE });

        expect(await state(slug)).toEqual(untouched);
    });

    // AC31: the buyer saw "Terbitkan" (approval off); approval is now on; the PO must not publish.
    test("a revision from the disabled mode is rejected after the mode turns on; the draft stays", async () => {
        setFlag(false);
        const slug = await completeDraft();
        await changeMode(true, "inherited:disabled");

        await expect(submit(slug, crypto.randomUUID(), "inherited:disabled")).rejects.toMatchObject({ statusCode: 409, code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE });

        expect(await state(slug)).toEqual(untouched);
    });

    test("after the first runtime change a missing revision is rejected before any effect", async () => {
        const slug = await completeDraft();
        await changeMode(false, "inherited:enabled");

        await expect(submit(slug, crypto.randomUUID())).rejects.toMatchObject({ statusCode: 409, code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE });

        expect(await state(slug)).toEqual(untouched);
    });

    test("an old persisted revision is rejected after a later change", async () => {
        const slug = await completeDraft();
        await changeMode(false, "inherited:enabled");
        await changeMode(true, "persisted:1");

        await expect(submit(slug, crypto.randomUUID(), "persisted:1")).rejects.toMatchObject({ code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE });
    });

    test("an inherited revision is stale once a persisted row exists, even for the same mode", async () => {
        const slug = await completeDraft();
        await changeMode(false, "inherited:enabled");
        await changeMode(true, "persisted:1");

        await expect(submit(slug, crypto.randomUUID(), "inherited:enabled")).rejects.toMatchObject({ code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE });
    });

    test("a legacy submit without a revision still works while the mode is inherited", async () => {
        const slug = await completeDraft();

        const { data } = await submit(slug, crypto.randomUUID());

        expect(data.status).toBe("PENDING_APPROVAL");
    });

    test("a current inherited revision that does not match the deployment flag is rejected", async () => {
        const slug = await completeDraft();

        await expect(submit(slug, crypto.randomUUID(), "inherited:disabled")).rejects.toMatchObject({ code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE });
    });
});

describe("the persisted policy decides the new submission (BR18)", () => {
    test("a persisted disabled mode publishes directly for a publisher, whatever the deployment flag says", async () => {
        const slug = await completeDraft();
        await changeMode(false, "inherited:enabled");
        setFlag(true);

        const { data } = await submit(slug, crypto.randomUUID(), "persisted:1");

        expect(data.status).toBe("ORDERED");
        expect(data.published_without_approval).toBe(true);
    });

    // AC23: newly enabled approval sends the complete draft to pending approval.
    test("a persisted enabled mode stops at pending approval over a disabled deployment flag", async () => {
        setFlag(false);
        const slug = await completeDraft();
        await changeMode(true, "inherited:disabled");

        const { data } = await submit(slug, crypto.randomUUID(), "persisted:1");

        expect(data.status).toBe("PENDING_APPROVAL");
        expect(data.published_without_approval).toBe(false);
    });

    // AC12, AC32: without the publish key the direct mode refuses; the draft stays.
    test("a persisted disabled mode refuses a submitter without the publish key", async () => {
        const slug = await completeDraft();
        await changeMode(false, "inherited:enabled");

        await expect(submit(slug, crypto.randomUUID(), "persisted:1", orderOnly)).rejects.toMatchObject({ statusCode: 403 });

        expect(await state(slug)).toEqual(untouched);
    });
});

describe("replay comes before the policy revision check (BR13, D14)", () => {
    test("an exact replay returns the stored first response after the policy changed", async () => {
        const slug = await completeDraft();
        const key = crypto.randomUUID();
        const first = await submit(slug, key, "inherited:enabled");
        expect(first.replayed).toBe(false);
        await changeMode(false, "inherited:enabled");

        const again = await resubmit(slug, key, "inherited:enabled");

        expect(again.replayed).toBe(true);
        expect(again.data.status).toBe("PENDING_APPROVAL");
        expect(again.data.version).toBe(first.data.version);
        expect(await prisma.purchaseApproval.count({ where: { purchase_order: { slug } } })).toBe(1);
    });

    test("a legacy replay without a revision still replays after the policy changed", async () => {
        const slug = await completeDraft();
        const key = crypto.randomUUID();
        await submit(slug, key);
        await changeMode(false, "inherited:enabled");

        const again = await resubmit(slug, key);

        expect(again.replayed).toBe(true);
    });

    test("the same key with another revision is an idempotency conflict, not a replay", async () => {
        const slug = await completeDraft();
        const key = crypto.randomUUID();
        await submit(slug, key, "inherited:enabled");
        await changeMode(false, "inherited:enabled");

        await expect(resubmit(slug, key, "persisted:1")).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });
});

describe("held-lock race (D12, D14)", () => {
    // A policy write in flight holds the exclusive lock. The submit waits, then sees the new revision.
    test("a submit waits for an in-flight policy write and then rejects the old revision", async () => {
        const slug = await completeDraft();
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const holding = new Promise<void>((resolve) => { locked = resolve; });
        const writer = prisma.$transaction(async (tx) => {
            await takeExclusivePolicyLock(tx);
            await tx.purchaseOrderApprovalPolicy.create({ data: { id: 1, po_approval_enabled: false, revision: 1 } });
            locked();
            await gate;
        }, { timeout: 20_000 });
        await holding;

        const pendingSubmit = submit(slug, crypto.randomUUID(), "inherited:enabled").then(() => "settled" as const, (error: unknown) => error);
        try {
            expect(await Promise.race([pendingSubmit, sleep(400)])).toBe("pending");
            expect(await state(slug)).toEqual(untouched);
        } finally {
            release();
        }
        await writer;
        const outcome = await pendingSubmit;

        expect(outcome).toMatchObject({ statusCode: 409, code: PURCHASE_APPROVAL_POLICY_CONFLICT_CODE });
        expect(await state(slug)).toEqual(untouched);
    });

    // A submit in flight holds the shared lock. The policy write waits, and the submit keeps its mode.
    test("a policy write waits for an in-flight submit", async () => {
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const holding = new Promise<void>((resolve) => { locked = resolve; });
        const submitter = prisma.$transaction(async (tx) => {
            await takeSharedPolicyLock(tx);
            locked();
            await gate;
        }, { timeout: 20_000 });
        await holding;

        const write = changeMode(false, "inherited:enabled").then(() => "settled" as const);
        try {
            expect(await Promise.race([write, sleep(400)])).toBe("pending");
            expect(await prisma.purchaseOrderApprovalPolicyChange.count()).toBe(0);
        } finally {
            release();
        }
        await submitter;

        expect(await write).toBe("settled");
        expect(await prisma.purchaseOrderApprovalPolicy.count()).toBe(1);
    });

    // An independent holder keeps the shared policy lock. Two submits on different POs must still finish.
    test("concurrent submits share the lock and do not block each other", async () => {
        const first = await completeDraft();
        const second = await createDraft({
            supplier_slug: `pap-${RUN}`, po_date: FIXED_NOW, destination_warehouse_slug: `pap-${RUN}`,
            items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        } as never, system, undefined, CREATOR);
        await completeDraftForGate(second.slug);
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        let locked: () => void = () => undefined;
        const holding = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await takeSharedPolicyLock(tx);
            locked();
            await gate;
        }, { timeout: 20_000 });
        await holding;

        try {
            const both = Promise.all([
                submit(first, crypto.randomUUID(), "inherited:enabled"),
                submit(second.slug, crypto.randomUUID(), "inherited:enabled"),
            ]);
            const outcome = await Promise.race([both, sleep(5_000)]);

            expect(outcome).not.toBe("pending");
            const results = outcome as Awaited<typeof both>;
            expect(results.map((result) => result.data.status)).toEqual(["PENDING_APPROVAL", "PENDING_APPROVAL"]);
            expect(results[0].data.slug).not.toBe(results[1].data.slug);
        } finally {
            release();
        }
        await holder;
    });
});
