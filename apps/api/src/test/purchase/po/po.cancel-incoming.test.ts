import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as poService from "../../../modules/application/purchase/po/po.service.js";
import type { RequestUser } from "../../../types/index.js";
import { cleanupItemQcPos, seedItemAwaitingIncoming, seedItemOrderedPo } from "./po-item-qc.fixture.js";

const SYSTEM_ACTOR: RequestUser = { id: "po-cancel-incoming", role: "superadmin", perms: [], email: "po-cancel-incoming@test.local", is_system: true };
beforeEach(cleanupItemQcPos);
afterEach(cleanupItemQcPos);

// Q12R CR-7: the PO cancel outstanding quantity subtracts the allocation of an AWAITING_RECEIPT Incoming.
// The item PO and its Incoming are inserted directly: the QC Incoming create and cancel writes of an item line are S4-2
// (BR22). The test asserts what the PO cancel reads: the allocation of an AWAITING_RECEIPT row, and its release.
describe("PO cancel with an AWAITING_RECEIPT Incoming allocation", () => {
    test("PO 100 with an Incoming of 60 cancels at most 40; after the Incoming cancel the full 100 is outstanding", async () => {
        const ctx = { po: await seedItemOrderedPo([100]) };
        const itemSlug = ctx.po.po_item_slugs[0]!;
        const incoming = await seedItemAwaitingIncoming(ctx.po, 60);
        expect(incoming.status).toBe("AWAITING_RECEIPT");
        const version = async () => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { version: true } })).version;
        const cancel = async (qty: number) => poService.cancelPurchaseOrder(ctx.po.po_slug, {
            expected_version: await version(), reason: "Sisa batal",
            cancellations: [{ item_slug: itemSlug, cancel_qty: qty, allocation_cancellations: [], manual_cancel_qty: qty }],
        }, SYSTEM_ACTOR, SYSTEM_ACTOR.email);

        await expect(cancel(41)).rejects.toThrow("Qty pembatalan melebihi sisa outstanding");
        const cancelled = await cancel(40);
        expect(cancelled.status).toBe("ORDERED");
        const item = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: ctx.po.po_item_ids[0]! }, select: { cancelled_qty: true } });
        expect(Number(item.cancelled_qty)).toBe(40);
        // The reserved 60 is still not cancellable while the Incoming is active.
        await expect(cancel(1)).rejects.toThrow("Qty pembatalan melebihi sisa outstanding");

        // The Incoming cancel write is S4-2: the reader is asserted on the CANCELLED row.
        await prisma.qCIncoming.update({ where: { id: incoming.id }, data: { status: "CANCELLED", cancel_reason: "Batal", cancelled_by: SYSTEM_ACTOR.email, cancelled_at: new Date() } });
        const closed = await cancel(60);
        expect(closed.status).toBe("CANCELLED");
    });
});
