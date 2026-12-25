import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import prisma from "../../../config/prisma.js";
import { deleteDraft } from "../../../modules/application/purchase/po/deleted-draft/deleted-draft.service.js";
import { cleanupUnitFixtures } from "../../forecast/sign-off/sign-off.fixtures.js";
import { poItemFixture } from "./po-item.fixture.js";
import type { RequestUser } from "../../../types/index.js";

// D9 T13 (AC24 last clause, D11, P1-R1-F10): the audit table of the one-time repair has no foreign key. The application draft delete
// (deleteDraft) removes the allocations of a DRAFT PO and keeps their audit rows. This test runs on the migrated test database, so
// it proves the application path; the migration test (po-allocation-cancel-unit.migration.test.ts, item 8) proves the SQL statement.
// bun test --serial src/test/purchase/po/po.cancel-repair-audit.test.ts

const PREFIX = "PCRA-";
const ACTOR = "po-cancel-repair-audit@test.local";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "system", role: "staff", perms: [], email: ACTOR, is_system: true };
const auditAllocationIds: string[] = [];

/** A DRAFT item PO with one line (ratio 100/1) and one allocation, as the old repair would have changed it. */
async function seedDraftWithRepairedAllocation(): Promise<{ poId: string; slug: string; lineId: string; allocationId: string; workOrderId: number }> {
    const tag = randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const item = await fixture.createItem(`${PREFIX}${tag}`);
    await fixture.linkSupplier(item.id, supplier.id, 1000);
    const wo = await fixture.createWorkOrder(item.id, 1, 2026, 1000);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), supplier_id: supplier.id, source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1, version: 1,
            po_date: new Date(), total_amount: 0, total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0, created_by: ACTOR, updated_by: ACTOR,
        },
    });
    const line = await prisma.purchaseOrderItem.create({
        data: {
            slug: `${PREFIX}item-${tag}`.toLowerCase(), po_id: po.id, item_id: item.id, item_type: "RM", unit_id: item.unitId, item_unit_ratio_n: 100, item_unit_ratio_d: 1,
            rm_code_snapshot: item.sku, rm_name_snapshot: item.sku, ordered_qty: 3, manual_qty: 1, unit_price: 1000,
        },
    });
    const allocation = await prisma.pOWorkOrderAllocation.create({
        data: { work_order_id: wo.id, po_item_id: line.id, allocated_qty: 300, cancelled_qty: 100, cancelled_line_qty: 1, created_by: ACTOR },
    });
    // The audit row of the migration: old 1 (the unconverted value), new 100 (the converted value), ratio 100/1.
    await prisma.pOAllocationCancelRepair.create({
        data: { allocation_id: allocation.id, work_order_id: wo.id, po_item_id: line.id, old_cancelled_qty: 1, new_cancelled_qty: 100, old_cancelled_line_qty: 1, new_cancelled_line_qty: 1, ratio_n: 100, ratio_d: 1 },
    });
    auditAllocationIds.push(allocation.id);
    return { poId: po.id, slug: po.slug, lineId: line.id, allocationId: allocation.id, workOrderId: wo.id };
}

async function cleanup(): Promise<void> {
    await prisma.purchaseOrderDeletionAudit.deleteMany({ where: { po_slug: { startsWith: PREFIX.toLowerCase() } } });
    // The repair audit rows have no foreign key, so the fixture cleanup never reaches them: the test removes its own rows.
    await prisma.pOAllocationCancelRepair.deleteMany({ where: { allocation_id: { in: auditAllocationIds } } });
    await fixture.cleanup();
    await cleanupUnitFixtures();
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("the audit row of the repair survives the draft delete (AC24, D11)", () => {
    test("Given a DRAFT PO whose allocation has an audit row, When the draft is deleted, Then the allocation is gone and the audit row stays unchanged", async () => {
        const seeded = await seedDraftWithRepairedAllocation();

        await deleteDraft(seeded.slug, { expected_version: 1, reason: "Duplikat" }, system, ACTOR);

        expect(await prisma.pOWorkOrderAllocation.findUnique({ where: { id: seeded.allocationId } })).toBeNull();
        expect(await prisma.purchaseOrderItem.findUnique({ where: { id: seeded.lineId } })).toBeNull();
        const audit = await prisma.pOAllocationCancelRepair.findUniqueOrThrow({ where: { allocation_id: seeded.allocationId } });
        expect(audit).toMatchObject({
            allocation_id: seeded.allocationId, work_order_id: seeded.workOrderId, po_item_id: seeded.lineId,
        });
        expect(audit.old_cancelled_qty.toString()).toBe("1");
        expect(audit.new_cancelled_qty.toString()).toBe("100");
        expect(audit.old_cancelled_line_qty.toString()).toBe("1");
        expect(audit.new_cancelled_line_qty.toString()).toBe("1");
        expect(audit.ratio_n.toString()).toBe("100");
        expect(audit.ratio_d.toString()).toBe("1");
    });

    test("Given the audit table, Then it holds no foreign key to the allocation (D11)", async () => {
        const rows = await prisma.$queryRaw<{ name: string }[]>`
            SELECT conname AS name FROM pg_constraint WHERE conrelid = 'po_allocation_cancel_repairs'::regclass AND contype = 'f'`;

        expect(rows).toEqual([]);
    });
});
