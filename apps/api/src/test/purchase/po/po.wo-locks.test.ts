import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, setSystemTime } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { cancelPurchaseOrder, createDraft, detail, list, listApprovals, replaceDraft } from "../../../modules/application/purchase/po/po.service.js";
import { deleteDraft } from "../../../modules/application/purchase/po/deleted-draft/deleted-draft.service.js";
import { approvePurchaseOrderData as approvePurchaseOrder, submitCompleteDraft as submitPurchaseOrder } from "./po-gate.fixture.js";
import { ResponsePurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import type { RequestUser } from "../../../types/index.js";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../forecast/sign-off/sign-off.fixtures.js";

// T5: the new PO-level response fields (N3, simple values) and the BR12 WO locks of every
// allocation writer on an existing PO (AC15 writer rows).

const RUN = Date.now().toString(36).slice(-6);
const RM_ID = `rm-wol-${RUN}`;
const ACTOR = "wo-locks@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
// CODE be r2 F4 (plan N5): every WO month, period key, and draft date comes from this instant.
const FIXED_NOW = new Date("2026-11-15T03:00:00.000Z");
const BUSINESS_PERIOD = currentPeriodMonth(FIXED_NOW);
const BUSINESS_YEAR = Number(BUSINESS_PERIOD.slice(0, 4));
const BUSINESS_MONTH = Number(BUSINESS_PERIOD.slice(5, 7));
let supplierId = 0;
let workOrderId = 0;
let warehouseId = "";

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { code: `WOL${RUN}` } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: RM_ID } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
    await prisma.supplier.deleteMany({ where: { code: `WOL${RUN}` } });
    await prisma.warehouse.deleteMany({ where: { slug: `wol-${RUN}` } });
}

// CODE be r2 F4 (plan N5): the clock is fixed, never the wall time.
beforeAll(() => { setSystemTime(FIXED_NOW); });
afterAll(() => { setSystemTime(); });
afterEach(async () => { await cleanupUnitFixtures(); });
beforeEach(async () => {
    await cleanup();
    const supplier = await prisma.supplier.create({ data: { code: `WOL${RUN}`, slug: `wol-${RUN}`, name: `WOL ${RUN}`, source: "LOCAL", currency: "IDR" } });
    supplierId = supplier.id;
    await prisma.rawMaterial.create({ data: { id: RM_ID, slug: RM_ID, barcode: RM_ID, name: `RM ${RUN}`, is_others: false } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplierId, currency: supplier.currency, raw_material_id: RM_ID, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
    const wo = await prisma.rMWorkOrder.create({ data: { rm_id: RM_ID, month: BUSINESS_MONTH, year: BUSINESS_YEAR, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR } });
    await releaseUnitsOf([wo.id]);
    workOrderId = wo.id;
    const warehouse = await prisma.warehouse.create({ data: { slug: `wol-${RUN}`, name: `WOL ${RUN}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    warehouseId = warehouse.id;
});
afterEach(cleanup);

const woDraft = (qty = 60) => ({
    supplier_slug: `wol-${RUN}`, po_date: FIXED_NOW, destination_warehouse_slug: `wol-${RUN}`,
    items: [{ rm_slug: RM_ID, ordered_qty: qty, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: qty }] }],
});
const manualDraft = () => ({
    supplier_slug: `wol-${RUN}`, po_date: FIXED_NOW, destination_warehouse_slug: `wol-${RUN}`,
    items: [{ rm_slug: RM_ID, ordered_qty: 5, manual_qty: 5, manual_reason: "Stok cadangan", unit_price: 1000, allocations: [] }],
});

/** Hold the WO row FOR UPDATE in a separate connection; run `start`; prove it waits; release. */
async function expectWaitsOnWorkOrderLock<T>(start: () => Promise<T>): Promise<T> {
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    try {
        await holder.query("BEGIN");
        await holder.query("SELECT id FROM rm_work_orders WHERE id = $1 FOR UPDATE", [workOrderId]);
        const holderPid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
        const settled = start().then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
        let blocked = false;
        for (let attempt = 0; attempt < 150 && !blocked; attempt += 1) {
            const rows = await holder.query<{ n: number }>(
                "SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))", [holderPid]);
            blocked = (rows.rows[0]?.n ?? 0) > 0;
            if (!blocked) await Bun.sleep(20);
        }
        await holder.query("COMMIT");
        const outcome = await settled;
        expect(blocked).toBe(true);
        if (!outcome.ok) throw outcome.error;
        return outcome.value;
    } finally {
        await holder.end();
    }
}

describe("N3 initial response fields", () => {
    test("detail returns the PO-level fields with their simple values and the stored manual_reason", async () => {
        const draft = await createDraft(manualDraft(), system, undefined, ACTOR);

        const response = await detail(draft.slug, system);

        expect(ResponsePurchaseOrderSchema.parse(response)).toBeTruthy();
        expect(response).toMatchObject({
            no_additional_charges: false, vat_exempt: false, published_without_approval: false, amend_choice_changes: [],
        });
        const itemSlug = response.items?.[0]?.slug ?? "";
        expect(response.item_extras).toEqual({ [itemSlug]: { manual_reason: "Stok cadangan", wo_open_qty: null } });
    });

    test("list and the approvals inbox return null for the detail-only fields", async () => {
        const draft = await createDraft(manualDraft(), system, undefined, ACTOR);
        await submitPurchaseOrder(draft.slug, { expected_version: 1 }, system, "submitter@test.local");
        // Other suites leave pending POs; keep this one first in the inbox order.
        await prisma.purchaseApproval.updateMany({ where: { purchase_order: { slug: draft.slug } }, data: { submitted_at: new Date(Date.now() + 86_400_000) } });

        // The inbox hides POs that the caller created or submitted (SoD), so a third party reads it.
        const approver: RequestUser = { ...system, email: "approver@test.local" };
        const listed = (await list({ page: 1, take: 25, supplier_slug: `wol-${RUN}`, scope: "draft" } as Parameters<typeof list>[0], system)).items.find((row) => row.slug === draft.slug);
        const inbox = (await listApprovals({ page: 1, take: 100, sort_by: "submitted_at", sort_order: "desc" }, approver)).items.find((row) => row.slug === draft.slug);
        expect(listed).toBeDefined();
        expect(inbox).toBeDefined();

        for (const row of [listed, inbox]) {
            // The gate fixture set both explicit choices before submit.
            expect(row).toMatchObject({
                no_additional_charges: true, vat_exempt: true, published_without_approval: false,
                completeness_missing: null, item_extras: null, amend_choice_changes: null,
            });
        }
    });
});

describe("BR12 WO locks of the allocation writers (AC15)", () => {
    test("draft create locks the WO rows before it inserts the PO", async () => {
        const created = await expectWaitsOnWorkOrderLock(() => createDraft(woDraft(), system, undefined, ACTOR));

        expect(created.items?.[0]?.allocations[0]?.allocated_qty).toBe(60);
    });

    test("replace that drops an allocation locks the WO of the old allocation", async () => {
        const draft = await createDraft(woDraft(), system, undefined, ACTOR);

        const replaced = await expectWaitsOnWorkOrderLock(() => replaceDraft(draft.slug, { ...manualDraft(), expected_version: 1 }, system, undefined, ACTOR));

        expect(replaced.items?.[0]?.allocations).toEqual([]);
    });

    test("draft delete locks the WO rows of its allocations", async () => {
        const draft = await createDraft(woDraft(), system, undefined, ACTOR);

        await expectWaitsOnWorkOrderLock(() => deleteDraft(draft.slug, { expected_version: 1, reason: "Duplikat" }, system, ACTOR));

        expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: workOrderId } })).toBe(0);
    });

    test("remainder cancel locks the WO rows of the cancelled allocations", async () => {
        const draft = await createDraft(woDraft(), system, undefined, ACTOR);
        const submitted = await submitPurchaseOrder(draft.slug, { expected_version: 1 }, system, "submitter@test.local");
        const ordered = await approvePurchaseOrder(draft.slug, { expected_version: submitted.version }, system, "approver@test.local");
        const item = ordered.items?.[0];
        if (!item) throw new Error("ordered PO has no item");

        const cancelled = await expectWaitsOnWorkOrderLock(() => cancelPurchaseOrder(draft.slug, {
            expected_version: ordered.version, reason: "Supplier kurang stok",
            cancellations: [{ item_slug: item.slug, cancel_qty: 10, manual_cancel_qty: 0, allocation_cancellations: [{ work_order_id: workOrderId, cancel_qty: 10 }] }],
        }, system, ACTOR));

        expect(cancelled.items?.[0]?.allocations[0]?.cancelled_qty).toBe(10);
    });
});
