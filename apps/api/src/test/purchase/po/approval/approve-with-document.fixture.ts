import { afterAll, afterEach, beforeAll, beforeEach, setSystemTime, spyOn } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import * as s3Lib from "../../../../lib/s3.js";
import { createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { submitPurchaseOrder } from "../../../../modules/application/purchase/po/approval/approval.service.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import type { RequestUser } from "../../../../types/index.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { cleanupUnitFixtures } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { signedFile } from "../../../fixtures/signed-document.js";
import { completeDraftForGate } from "../po-gate.fixture.js";
import { poItemFixture, type PoItemRef } from "../po-item.fixture.js";

// The world of the approve-with-document tests (T12): a local supplier, one RM item with a Work Order, S3 spies,
// and a fixed clock. `pending()` returns a PO that Staff A submitted. Test code only.

export const SUBMITTER = "pad-staff-a@test.local";
export const APPROVER = "pad-approver-b@test.local";
export const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const system: RequestUser = { id: "system", role: "staff", perms: [], email: SUBMITTER, is_system: true };

export type PendingPo = { slug: string; id: string; version: number };

export function useApproveWorld(prefix: string) {
    const run = Date.now().toString(36).slice(-6);
    const code = `${prefix}${run}`;
    const fixture = poItemFixture(`${code}-`);
    const period = currentPeriodMonth(FIXED_NOW);
    const year = Number(period.slice(0, 4));
    const month = Number(period.slice(5, 7));
    let rm: PoItemRef;
    let workOrderId = 0;
    const tokens = { approve: "", submitter: "", read: "", importApprove: "", publisher: "", orderOnly: "" };
    const staff = (perms: string[], email: string) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

    const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
    const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
    const setFlag = (enabled: boolean): void => { (env as { PURCHASE_PO_APPROVAL_ENABLED: boolean }).PURCHASE_PO_APPROVAL_ENABLED = enabled; };

    async function cleanup(): Promise<void> {
        const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code } }, select: { id: true } });
        const poIds = pos.map((po) => po.id);
        await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: { in: poIds } } } });
        await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
        await prisma.purchaseTrackingPoEta.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.rMWorkOrderChange.deleteMany({ where: { work_order_id: workOrderId || -1 } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
        await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
        await fixture.cleanup();
        await prisma.supplier.deleteMany({ where: { code } });
        await prisma.warehouse.deleteMany({ where: { slug: `pad-${run}` } });
        await prisma.loggingActivity.deleteMany({ where: { email: { in: [SUBMITTER, APPROVER] } } });
        await prisma.purchaseOrderNumberSequence.deleteMany({ where: { prefix: "POL", period_key: FIXED_NOW.toISOString().slice(0, 10).replaceAll("-", "") } });
    }

    beforeAll(async () => {
        setSystemTime(FIXED_NOW);
        tokens.approve = await staff(["purchase:po:local:approve"], APPROVER);
        tokens.submitter = await staff(["purchase:po:local:approve", "purchase:po:local:order"], SUBMITTER);
        tokens.read = await staff(["purchase:po:local:read"], APPROVER);
        tokens.importApprove = await staff(["purchase:po:import:approve"], APPROVER);
        tokens.publisher = await staff(["purchase:po:local:order", "purchase:po:local:publish", "purchase:po:local:read"], SUBMITTER);
        tokens.orderOnly = await staff(["purchase:po:local:order"], SUBMITTER);
    });
    beforeEach(async () => {
        await cleanup();
        setFlag(true);
        putSpy.mockClear(); deleteSpy.mockClear();
        putSpy.mockImplementation(async () => {});
        deleteSpy.mockImplementation(async () => {});
        const supplier = await prisma.supplier.create({ data: { code, slug: `pad-${run}`, name: `PAD ${run}`, source: "LOCAL", currency: "IDR" } });
        rm = await fixture.createItem(`${code}-RM`);
        await fixture.linkSupplier(rm.id, supplier.id, 1000);
        workOrderId = (await fixture.createWorkOrder(rm.id, month, year, 100)).id;
        await prisma.warehouse.create({ data: { slug: `pad-${run}`, name: `PAD ${run}`, type: ["RAW_MATERIAL"], updated_by: SUBMITTER } });
    });
    afterEach(async () => {
        setFlag(true);
        await cleanupUnitFixtures();
        await cleanup();
    });
    afterAll(() => { setSystemTime(); putSpy.mockRestore(); deleteSpy.mockRestore(); });

    /** A complete `DRAFT` PO that passes the publish gate (T13 submits it with the setting off). */
    async function draft(): Promise<{ slug: string; id: string; version: number }> {
        const created = await createDraft({
            supplier_slug: `pad-${run}`, po_date: FIXED_NOW, destination_warehouse_slug: `pad-${run}`,
            items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 100, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 100 }] }],
        }, system, undefined, SUBMITTER);
        await completeDraftForGate(created.slug);
        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { id: true, version: true } });
        return { slug: created.slug, id: row.id, version: row.version };
    }

    /** A `PENDING_APPROVAL` PO submitted by `SUBMITTER`. `withoutEta` clears the delivery date after the submit (AC6). */
    async function pending(options: { withoutEta?: boolean } = {}): Promise<PendingPo> {
        const draft = await createDraft({
            supplier_slug: `pad-${run}`, po_date: FIXED_NOW, destination_warehouse_slug: `pad-${run}`,
            items: [{ item_id: rm.id, unit_id: rm.unitId, ordered_qty: 100, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: 100 }] }],
        }, system, undefined, SUBMITTER);
        await completeDraftForGate(draft.slug);
        const submitted = (await submitPurchaseOrder(draft.slug, { expected_version: draft.version, idempotency_key: crypto.randomUUID() }, system, SUBMITTER)).data;
        if (options.withoutEta === true) await prisma.purchaseOrder.update({ where: { slug: draft.slug }, data: { expected_delivery_date: null } });
        const row = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug }, select: { id: true } });
        return { slug: draft.slug, id: row.id, version: submitted.version };
    }

    const approveForm = (token: string | null, slug: string, body: FormData) =>
        app.request(`/api/app/purchase/po/${slug}/approve`, { method: "POST", headers: token === null ? {} : { Authorization: `Bearer ${token}` }, body });

    /** POST /:slug/approve as multipart. `file: null` sends no document part; `extra` adds more text parts. */
    function approve(token: string | null, slug: string, fields: { version: number; key?: string; file?: File | null; extra?: Record<string, string> }) {
        const form = new FormData();
        form.append("expected_version", String(fields.version));
        form.append("idempotency_key", fields.key ?? crypto.randomUUID());
        if (fields.file !== null) form.append("document", fields.file ?? signedFile("pdf", { name: "po-signed.pdf", size: 2048 }));
        for (const [name, value] of Object.entries(fields.extra ?? {})) form.append(name, value);
        return approveForm(token, slug, form);
    }

    return { code, tokens, putSpy, deleteSpy, pending, draft, approve, approveForm, system, setFlag };
}
