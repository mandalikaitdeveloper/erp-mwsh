import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as poService from "../../../modules/application/purchase/po/po.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cleanupQcIncoming, createInput, seedQcContext, SYSTEM_ACTOR } from "../../qc/incoming/incoming.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

// Q12R CR-7: the PO cancel outstanding quantity subtracts the allocation of an AWAITING_RECEIPT Incoming.
// KEPT RED (T10, BR3, N4): `seedQcContext` writes an old `rm_id` PO and the PO detail answers 404 for it (AC4). A QC
// Incoming on an item PO is S4-2 (BR22), so the owner of S4-2 (or ARC at T26) moves this test to an item PO.
describe("PO cancel with an AWAITING_RECEIPT Incoming allocation", () => {
    test("PO 100 with an Incoming of 60 cancels at most 40; after the Incoming cancel the full 100 is outstanding", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const itemSlug = ctx.po.po_item_slugs[0]!;
        const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: itemSlug, sj_qty: 60 }] }), SYSTEM_ACTOR);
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

        await incomingService.cancel(incoming.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        const closed = await cancel(60);
        expect(closed.status).toBe("CANCELLED");
    });
});
