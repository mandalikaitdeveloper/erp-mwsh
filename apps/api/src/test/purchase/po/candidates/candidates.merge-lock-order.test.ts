import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { addToDraft } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { cancelPurchaseOrder, createDraft } from "../../../../modules/application/purchase/po/po.service.js";
import { approvePurchaseOrderData, submitCompleteDraft } from "../po-gate.fixture.js";
import type { RequestUser } from "../../../../types/index.js";

// CODE be-s2 r1 F1 (D14, BR12): a candidate add-to-draft that merges into an existing draft locked
// its chosen WO in the candidate hook before the id-ordered WO lock of replace. With two WOs, a
// merge that holds the higher id and a cancel that holds the lower id waited on each other.

const RUN = Date.now().toString(36).slice(-6);
const PREFIX = `rm-mlo-${RUN}-`;
const ACTOR = "merge-lock-order@test.local";
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const RM_LOW = `${PREFIX}a`;
const RM_HIGH = `${PREFIX}b`;
const WAREHOUSE = `${PREFIX}wh`;
let woLow = 0;
let woHigh = 0;

async function cleanup(): Promise<void> {
    const pos = await prisma.purchaseOrder.findMany({ where: { supplier: { slug: { startsWith: PREFIX } } }, select: { id: true } });
    const poIds = pos.map((po) => po.id);
    await prisma.purchaseCandidateDraftRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderDecisionRequest.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseApproval.deleteMany({ where: { purchase_order_id: { in: poIds } } });
    await prisma.purchaseOrderChange.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: { in: poIds } } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderPaymentTerm.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrderCharge.deleteMany({ where: { po_id: { in: poIds } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
    await prisma.rMWorkOrderChange.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: PREFIX } } });
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { id: { startsWith: PREFIX } } });
    await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.warehouse.deleteMany({ where: { slug: WAREHOUSE } });
}

beforeEach(async () => {
    await cleanup();
    const supplierA = await prisma.supplier.create({ data: { code: `MLA${RUN}`, slug: `${PREFIX}sup-a`, name: "MLO A", source: "LOCAL", currency: "IDR" } });
    const supplierB = await prisma.supplier.create({ data: { code: `MLB${RUN}`, slug: `${PREFIX}sup-b`, name: "MLO B", source: "LOCAL", currency: "IDR" } });
    await prisma.warehouse.create({ data: { slug: WAREHOUSE, name: WAREHOUSE, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    const now = new Date();
    for (const rmId of [RM_LOW, RM_HIGH]) {
        await prisma.rawMaterial.create({ data: { id: rmId, slug: rmId, barcode: rmId, name: rmId, is_others: false } });
        // Supplier A is the preferred supplier (the LOCAL candidate bucket); B also sells both RMs.
        await prisma.supplierMaterial.create({ data: { supplier_id: supplierA.id, raw_material_id: rmId, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true } });
        await prisma.supplierMaterial.create({ data: { supplier_id: supplierB.id, raw_material_id: rmId, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: false } });
    }
    const make = (rmId: string) => prisma.rMWorkOrder.create({
        data: { rm_id: rmId, month: now.getUTCMonth() + 1, year: now.getUTCFullYear(), quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: now, created_by: ACTOR },
    });
    woLow = (await make(RM_LOW)).id;
    woHigh = (await make(RM_HIGH)).id;
    expect(woLow).toBeLessThan(woHigh);
});
afterEach(cleanup);
afterAll(cleanup);

const line = (rmId: string, workOrderId: number, qty: number) => ({
    rm_slug: rmId, ordered_qty: qty, manual_qty: 0, unit_price: 1000, allocations: [{ work_order_id: workOrderId, allocated_qty: qty }],
});
const draftBody = (supplier: string, lines: ReturnType<typeof line>[], poDate: Date) => ({
    supplier_slug: `${PREFIX}${supplier}`, destination_warehouse_slug: WAREHOUSE, po_date: poDate, items: lines,
});
const isDeadlock = (outcome: PromiseSettledResult<unknown>): boolean =>
    outcome.status === "rejected" && /deadlock|40P01/i.test(String((outcome.reason as { message?: string })?.message ?? outcome.reason));

/** Hold `workOrderId` FOR UPDATE in a separate connection while `start` runs; release once it waits. */
async function whileHoldingWorkOrder<T>(workOrderId: number, start: () => Promise<T>[]): Promise<PromiseSettledResult<T>[]> {
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    try {
        await holder.query("BEGIN");
        await holder.query("SELECT id FROM rm_work_orders WHERE id = $1 FOR UPDATE", [workOrderId]);
        const pid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
        const settled = Promise.allSettled(start());
        for (let attempt = 0; attempt < 150; attempt += 1) {
            const rows = await holder.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))", [pid]);
            if ((rows.rows[0]?.n ?? 0) >= 2) break;
            await Bun.sleep(20);
        }
        await holder.query("COMMIT");
        return await settled;
    } finally {
        await holder.end();
    }
}

describe("CODE be-s2 F1: candidate merge and cancel on two WOs, no deadlock", () => {
    test("a merge that adds the higher WO and a cancel of a PO that holds both WOs both finish", async () => {
        const nextMonth = new Date(); nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 15);
        // Draft A of supplier A (this month) holds the lower WO; the candidate merge adds the higher WO.
        const draftA = await createDraft(draftBody("sup-a", [line(RM_LOW, woLow, 10)], new Date()) as never, system, undefined, ACTOR);
        // PO B of supplier B (next month, so the one-active-PO-per-month rule allows it) holds both WOs.
        const draftB = await createDraft(draftBody("sup-b", [line(RM_LOW, woLow, 10), line(RM_HIGH, woHigh, 10)], nextMonth) as never, system, undefined, ACTOR);
        const pending = await submitCompleteDraft(draftB.slug, { expected_version: draftB.version, idempotency_key: randomUUID() }, system, "submitter@test.local");
        const ordered = await approvePurchaseOrderData(draftB.slug, { expected_version: pending.version, idempotency_key: randomUUID() }, system, "approver@test.local");
        const items = ordered.items ?? [];
        const wo = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woHigh } });

        // Hold the lower WO: cancel B takes it first and waits; the merge takes the higher WO in its hook
        // first, then waits on the lower one. Releasing the holder lets both run into each other.
        const outcomes = await whileHoldingWorkOrder<unknown>(woLow, () => [
            addToDraft("LOCAL", RM_HIGH, {
                supplier_slug: `${PREFIX}sup-a`, qty: 5, unit_price: 1000, currency: "IDR",
                work_order_id: woHigh, expected_work_order_version: wo.version, month: wo.month, year: wo.year, idempotency_key: randomUUID(),
            }, system, ACTOR),
            cancelPurchaseOrder(draftB.slug, {
                expected_version: ordered.version, reason: "Supplier kurang stok",
                cancellations: items.map((item) => ({
                    item_slug: item.slug, cancel_qty: 1, manual_cancel_qty: 0,
                    allocation_cancellations: [{ work_order_id: item.allocations[0]!.work_order_id, cancel_qty: 1 }],
                })),
            }, system, ACTOR),
        ]);

        expect(outcomes.filter(isDeadlock)).toEqual([]);
        expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "fulfilled"]);
        expect((await prisma.purchaseOrderItem.count({ where: { po: { slug: draftA.slug } } }))).toBe(2);
    });
});
