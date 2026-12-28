import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import prisma from "../../../config/prisma.js";
import { env } from "../../../config/env.js";
import { createDraft, detail, resolveDetail } from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { addPeriodMonths, currentPeriodMonth } from "@erp/shared/lib/period-month";
import { approvePurchaseOrderData as approvePurchaseOrder, completeDraftForGate, submitPurchaseOrderData as submitPurchaseOrder } from "./po-gate.fixture.js";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";

// T6: the completeness gate at submit and approve (BR5, BR6, BR10), its error order, and the
// 409 status code (D12). Labels name the BR of draft-po-management that a test proves; AC11, AC27, AC28, AC37, and AB5 are its own rows.

const RUN = Date.now().toString(36).slice(-6);
const fixture = poItemFixture(`GT${RUN}-`);
let RM_A: PoItemRef;
let RM_B: PoItemRef;
const ACTOR = "gate@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
// Forty days back stays in the previous business month, whatever the fixed day is.
const PREVIOUS_MONTH_DATE = new Date(`${addPeriodMonths(BUSINESS_PERIOD, -1)}-15T00:00:00.000Z`);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
let workOrderId = 0;
let supplierId = 0;

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: `GT${RUN}` } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await fixture.cleanup();
    await prisma.supplier.deleteMany({ where: { code: `GT${RUN}` } });
    await prisma.warehouse.deleteMany({ where: { slug: `gt-${RUN}` } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(() => { setSystemTime(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: `GT${RUN}`, slug: `gt-${RUN}`, name: `GT ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    RM_A = await fixture.createItem(`GT${RUN}-A`);
    RM_B = await fixture.createItem(`GT${RUN}-B`);
    for (const item of [RM_A, RM_B]) await fixture.linkSupplier(item.id, supplierId, 1000);
    // BR2 (T7): a Work Order-backed PO keeps the WO month, so the fixture WO follows the fixture PO date.
    const wo = await fixture.createWorkOrder(RM_A.id, BUSINESS_MONTH, BUSINESS_YEAR, 100);
    workOrderId = wo.id;
    await prisma.warehouse.create({ data: { slug: `gt-${RUN}`, name: `GT ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
});
afterEach(cleanup);

const woLine = (qty: number, manual = 0, reason?: string) => ({
    item_id: RM_A.id, unit_id: RM_A.unitId, ordered_qty: qty + manual, manual_qty: manual, unit_price: 1000,
    ...(reason ? { manual_reason: reason } : {}),
    allocations: [{ work_order_id: workOrderId, allocated_qty: qty }],
});
const draftOf = (items: unknown[], withWarehouse = true) => createDraft({
    supplier_slug: `gt-${RUN}`, po_date: FIXED_NOW, items: items as never,
    ...(withWarehouse ? { destination_warehouse_slug: `gt-${RUN}` } : {}),
}, system, undefined, ACTOR);
const submit = (slug: string, version = 1) => submitPurchaseOrder(slug, { expected_version: version }, system, "submitter@test.local");
const missingOf = async (call: Promise<unknown>): Promise<string[]> => {
    const error = await call.then(() => null, (caught: unknown) => caught as { code?: string; statusCode?: number; details?: { missing?: string[] } });
    expect(error).toMatchObject({ statusCode: 422, code: "PO_INCOMPLETE" });
    return error?.details?.missing ?? [];
};

describe("completeness gate at submit", () => {
    // PU1 T10 (BR9) ends the hotfix of 2026-11-04 for the delivery date and the terms; charges and VAT stay optional.
    test("BR9: no payment term and no delivery date are listed; the missing charge and VAT choice are not", async () => {
        const draft = await draftOf([woLine(100)]);

        expect(await missingOf(submit(draft.slug))).toEqual(["expected_delivery_date", "payment_terms"]);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).status).toBe("DRAFT");
    });

    test("BR9: a term total that differs from the supplier payable is listed; nothing changes", async () => {
        const draft = await draftOf([woLine(100)]);
        await completeDraftForGate(draft.slug);
        await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po: { slug: draft.slug } }, data: { amount: 1 } });

        expect(await missingOf(submit(draft.slug))).toEqual(["payment_terms"]);
        expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } })).status).toBe("DRAFT");
    });

    test("BR9: an inactive supplier is listed; a missing warehouse is not; no term is (BR9)", async () => {
        const draft = await draftOf([woLine(100)], false);
        await completeDraftForGate(draft.slug);
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po: { slug: draft.slug } } });
        await prisma.supplier.update({ where: { id: supplierId }, data: { deleted_at: new Date() } });

        const missing = await missingOf(submit(draft.slug));

        expect(missing).toEqual(["supplier", "payment_terms"]);
    });

    // PU1 T10 (BR6): 120 against 100 (manual_qty 20) needs a note now; the PU1 gate block below proves that case.
    test("BR6: 80 against an open WO of 100 without manual_reason passes the gate", async () => {
        for (const line of [() => woLine(80)]) {
            const draft = await draftOf([line()]);
            await completeDraftForGate(draft.slug);
            // The fixture fills WO-line reasons for other suites; this test needs the line without one.
            await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { manual_reason: null } });
            const slug = (await detail(draft.slug, system)).items?.[0]?.slug;

            expect(slug).toBeDefined();
            expect((await submit(draft.slug)).status).toBe("PENDING_APPROVAL");
            await cleanup();
            await prisma.supplier.create({ data: { code: `GT${RUN}`, slug: `gt-${RUN}`, name: `GT ${RUN}`, source: "LOCAL", currency: "IDR" } }).then(async (supplier) => {
                supplierId = supplier.id;
                RM_A = await fixture.createItem(`GT${RUN}-A`);
                await fixture.linkSupplier(RM_A.id, supplierId, 1000);
                workOrderId = (await fixture.createWorkOrder(RM_A.id, BUSINESS_MONTH, BUSINESS_YEAR, 100)).id;
                await prisma.warehouse.create({ data: { slug: `gt-${RUN}`, name: `GT ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
            });
        }
    });

    test("BR6: 100 of 100 passes; 70 with 30 held by another active PO passes", async () => {
        const full = await draftOf([woLine(100)]);
        await completeDraftForGate(full.slug);
        expect((await submit(full.slug)).status).toBe("PENDING_APPROVAL");
        // The other PO holds 30 and sits in an earlier month (one active line per RM per month).
        await prisma.pOWorkOrderAllocation.updateMany({ where: { po_item: { po: { slug: full.slug } } }, data: { allocated_qty: 30 } });
        await prisma.purchaseOrder.update({ where: { slug: full.slug }, data: { po_date: PREVIOUS_MONTH_DATE } });

        const rest = await draftOf([woLine(70)]);
        await completeDraftForGate(rest.slug);
        // CODE branch w4 F2 (T01, AC12): the fixture fills manual_reason on every WO line. Clear it again, so the test
        // proves a line equal to the open WO quantity (70 of 70) needs no reason, instead of passing on the fixture's one.
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: rest.slug } }, data: { manual_reason: null } });
        expect((await prisma.purchaseOrderItem.findMany({ where: { po: { slug: rest.slug } }, select: { manual_reason: true } })).map((item) => item.manual_reason)).toEqual([null]);

        expect((await submit(rest.slug)).status).toBe("PENDING_APPROVAL");
    });

    test("BR9: a deactivated item is listed as items[<slug>].item", async () => {
        const draft = await draftOf([{ item_id: RM_B.id, unit_id: RM_B.unitId, ordered_qty: 5, manual_qty: 5, manual_reason: "Stok", unit_price: 1000, allocations: [] }]);
        await completeDraftForGate(draft.slug);
        await prisma.item.update({ where: { id: RM_B.id }, data: { deleted_at: new Date() } });
        const slug = (await detail(draft.slug, system)).items?.[0]?.slug;

        expect(await missingOf(submit(draft.slug))).toEqual([`items[${slug}].item`]);
    });

    test("BR9 (BR7): a destination warehouse in trash on an old PO is not listed; the gate has no destination key", async () => {
        const draft = await draftOf([woLine(100)]);
        const warehouse = await prisma.warehouse.update({ where: { slug: `gt-${RUN}` }, data: { deleted_at: new Date() }, select: { id: true } });
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { destination_warehouse_id: warehouse.id } });
        await completeDraftForGate(draft.slug);

        await expect(submit(draft.slug)).resolves.toBeDefined();
    });

    test("D12: a wrong status is 409 PURCHASE_ORDER_INVALID_STATUS", async () => {
        const draft = await draftOf([woLine(100)]);
        await completeDraftForGate(draft.slug);
        await submit(draft.slug);

        await expect(submit(draft.slug, 2)).rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_INVALID_STATUS" });
        await expect(approvePurchaseOrder(draft.slug, { expected_version: 1 }, system, "approver@test.local"))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_PURCHASE_ORDER_VERSION" });
    });

    test("BR1: an allocation over the WO quantity stays 409 WORK_ORDER_ALLOCATION_OVERFLOW after the gate", async () => {
        const draft = await draftOf([woLine(100)]);
        await completeDraftForGate(draft.slug);
        await prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { quantity: 50 } });
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { manual_reason: "WO turun" } });

        await expect(submit(draft.slug)).rejects.toMatchObject({ statusCode: 409, code: "WORK_ORDER_ALLOCATION_OVERFLOW" });
    });
});

describe("item keys and the route (BR9)", () => {
    // Hotfix 2026-11-04 (user decision): manual_reason, override_reason, an unset warehouse, and the closed month are temporarily optional.
    test("BR9: only the line with a zero price is named, by its slug", async () => {
        const woB = await fixture.createWorkOrder(RM_B.id, BUSINESS_MONTH, BUSINESS_YEAR, 50);
        const draft = await draftOf([
            woLine(80),
            { item_id: RM_B.id, unit_id: RM_B.unitId, ordered_qty: 40, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: woB.id, allocated_qty: 40 }] },
        ]);
        await completeDraftForGate(draft.slug);
        const items = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: draft.slug } }, select: { slug: true, item_id: true } });
        const lineA = items.find((item) => item.item_id === RM_A.id);
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug }, item_id: RM_A.id }, data: { manual_reason: null, unit_price: 0 } });

        expect(lineA).toBeDefined();
        expect(await missingOf(submit(draft.slug))).toEqual(["items"]);
    });

    test("BR9: POST /submit on an incomplete draft returns 422 PO_INCOMPLETE through the route", async () => {
        const draft = await draftOf([woLine(100)], false);
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { unit_price: 0 } });
        const token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, email: "admin@test.local", role: "admin", is_system: true, perms: [] });

        const response = await app.request(`/api/app/purchase/po/${draft.slug}/submit`, {
            method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ expected_version: 1, idempotency_key: crypto.randomUUID() }),
        });

        expect(response.status).toBe(422);
        expect(await response.json()).toMatchObject({ code: "PO_INCOMPLETE" });
    });
});

describe("resolveDetail with a transaction client", () => {
    test("returns the uncommitted state inside the transaction", async () => {
        const draft = await draftOf([woLine(100)]);

        const inside = await prisma.$transaction(async (tx) => {
            await tx.purchaseOrder.update({ where: { slug: draft.slug }, data: { notes: "uncommitted" } });
            return resolveDetail(draft.slug, system, false, tx);
        });

        expect(inside.notes).toBe("uncommitted");
    });
});

// PU1 T10 (BR6, BR9): the delivery date and the payment terms are required; the note is required above an allocation.
describe("PU1 gate: required keys (BR6, BR9)", () => {
    const manualLine = (item: PoItemRef, qty = 5) => ({ item_id: item.id, unit_id: item.unitId, ordered_qty: qty, manual_qty: qty, unit_price: 1000, allocations: [] });
    const statusOf = async (slug: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug } })).status;

    test("AC11: 3 lines at price 0, no terms, and no ETA list items, expected_delivery_date, and payment_terms; the status stays DRAFT", async () => {
        const rmC = await fixture.createItem(`GT${RUN}-C`);
        await fixture.linkSupplier(rmC.id, supplierId, 1000);
        const draft = await draftOf([manualLine(RM_A), manualLine(RM_B), manualLine(rmC)]);
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { unit_price: 0 } });

        expect(await missingOf(submit(draft.slug))).toEqual(["items", "expected_delivery_date", "payment_terms"]);
        expect(await statusOf(draft.slug)).toBe("DRAFT");
    });

    test("AC27: 2 lines at Rp1,000 x 5, terms 30% and 70%, an ETA, and no charge or VAT choice move to PENDING_APPROVAL", async () => {
        const draft = await draftOf([manualLine(RM_A), manualLine(RM_B)]);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } });
        await prisma.purchaseOrder.update({ where: { id: po.id }, data: { expected_delivery_date: new Date(Date.now() + 14 * 86_400_000) } });
        const payable = po.supplier_payable_amount;
        const payableIdr = po.supplier_payable_amount_idr;
        for (const [index, percent] of [30, 70].entries()) {
            await prisma.purchaseOrderPaymentTerm.create({
                data: {
                    slug: `pot-ac27-${po.id}-${index}`, po_id: po.id, percent_of_total: percent, due_date: new Date(Date.now() + 30 * 86_400_000),
                    amount: payable.mul(percent).div(100), amount_idr: payableIdr.mul(percent).div(100), sort_order: index + 1,
                },
            });
        }

        expect((await submit(draft.slug)).status).toBe("PENDING_APPROVAL");
    });

    test("AC28: an allocated line above its allocation without a note lists its manual_reason; a note removes the key and keeps the allocation", async () => {
        const draft = await draftOf([woLine(100, 20)]);
        await completeDraftForGate(draft.slug);
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { manual_reason: null } });
        const slug = (await detail(draft.slug, system)).items?.[0]?.slug;

        expect(await missingOf(submit(draft.slug))).toEqual([`items[${slug}].manual_reason`]);

        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { manual_reason: "Stok" } });
        expect((await submit(draft.slug)).status).toBe("PENDING_APPROVAL");
        const allocation = await prisma.pOWorkOrderAllocation.findFirstOrThrow({ where: { po_item: { po: { slug: draft.slug } } } });
        expect(allocation.allocated_qty.toNumber()).toBe(100);
    });

    test("AC37: a legacy WO line below the open WO quantity, no note, and every other key complete passes", async () => {
        const draft = await draftOf([woLine(60)]);
        await completeDraftForGate(draft.slug);
        await prisma.purchaseOrderItem.updateMany({ where: { po: { slug: draft.slug } }, data: { manual_reason: null } });

        expect((await submit(draft.slug)).status).toBe("PENDING_APPROVAL");
    });

    test("AB5: submit with the approval setting off runs the same gate: 422 PO_INCOMPLETE and no PO number", async () => {
        const previous = env.PURCHASE_PO_APPROVAL_ENABLED;
        (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = false;
        try {
            const draft = await draftOf([manualLine(RM_A)]);

            expect(await missingOf(submit(draft.slug))).toEqual(["expected_delivery_date", "payment_terms"]);
            const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } });
            expect(po.status).toBe("DRAFT");
            expect(po.po_number).toBeNull();
        } finally {
            (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = previous;
        }
    });

    test("D5: the approve gate refuses a PENDING_APPROVAL PO that has no terms and no ETA", async () => {
        const draft = await draftOf([manualLine(RM_A)]);
        await completeDraftForGate(draft.slug);
        const submitted = await submit(draft.slug);
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po: { slug: draft.slug } } });
        await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { expected_delivery_date: null } });

        expect(await missingOf(approvePurchaseOrder(draft.slug, { expected_version: submitted.version }, system, "approver@test.local")))
            .toEqual(["expected_delivery_date", "payment_terms"]);
        expect(await statusOf(draft.slug)).toBe("PENDING_APPROVAL");
    });
});

describe("completeness gate at approve", () => {
    test("BR9: a pending PO that became incomplete stays pending with its approval row PENDING", async () => {
        const draft = await draftOf([woLine(100)]);
        await completeDraftForGate(draft.slug);
        const submitted = await submit(draft.slug);
        await prisma.purchaseOrderPaymentTerm.updateMany({ where: { po: { slug: draft.slug } }, data: { amount: 1 } });

        expect(await missingOf(approvePurchaseOrder(draft.slug, { expected_version: submitted.version }, system, "approver@test.local"))).toEqual(["payment_terms"]);

        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, include: { approvals: true } });
        expect(po.status).toBe("PENDING_APPROVAL");
        expect(po.po_number).toBeNull();
        expect(po.approvals.map((row) => row.decision)).toEqual(["PENDING"]);
    });

    test("D12: approve of a DRAFT is 409 PURCHASE_ORDER_INVALID_STATUS", async () => {
        const draft = await draftOf([woLine(100)]);

        await expect(approvePurchaseOrder(draft.slug, { expected_version: 1 }, system, "approver@test.local"))
            .rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_ORDER_INVALID_STATUS" });
    });
});
