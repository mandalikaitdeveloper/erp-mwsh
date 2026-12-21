import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { receive } from "../../../modules/application/qc/incoming/incoming.receive.service.js";
import { cleanupItemQcPos } from "../../purchase/po/po-item-qc.fixture.js";
import { cleanupAwaitingReceives, receiveBody, RECEIVE_ACTOR, seedAwaitingReceive, type AwaitingReceive } from "./incoming.receive-item.fixture.js";

// T6b: `Terima Fisik` on items, at the service (`incoming.receive.service`), because the incoming service, the routes, and PO Tracking
// do not load until T6c to T8b (plan N1). AC6: a receipt posts HOLD at Gudang QC in the item unit. R3: one movement per receipt row.
// BR15: the delivery note names. BR2: the item ledger only. Route and shipment-linked cases wait for T6d (see the T6b report).
const cleanup = async () => {
    await cleanupAwaitingReceives();
    await cleanupItemQcPos();
};
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

const balance = async (ctx: AwaitingReceive, warehouseId: string, condition: "GOOD" | "HOLD" | "REJECT"): Promise<string> =>
    (await prisma.itemStockBalance.findFirst({ where: { item_id: ctx.po.item_ids[0]!, warehouse_id: warehouseId, stock_condition: condition } }))?.qty.toFixed() ?? "0";

describe("receive on items (T6b)", () => {
    test("AC6: a receipt posts HOLD at Gudang QC in the item unit and nothing at the destination", async () => {
        const ctx = await seedAwaitingReceive({ qty: 100, ratio: 2 });

        const result = await receive(ctx.incoming_slug, receiveBody(ctx, [{ qty: 40 }]), RECEIVE_ACTOR);

        expect(result.replayed).toBe(false);
        expect(await balance(ctx, ctx.po.qc_warehouse_id, "HOLD")).toBe("80");
        expect(await balance(ctx, ctx.po.qc_warehouse_id, "GOOD")).toBe("0");
        expect(await balance(ctx, ctx.po.warehouse_id, "GOOD")).toBe("0");
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming_id: ctx.incoming_id } });
        expect(lot).toMatchObject({ item_id: ctx.po.item_ids[0], item_type: "RM", stock_place: "QC_WAREHOUSE", rm_id: null });
        expect(lot.hold_qty.toFixed()).toBe("40");
        expect(lot.received_qty.toFixed()).toBe("40");
    });

    test("R3: two receipt rows of one item keep one movement and one posting group each", async () => {
        const ctx = await seedAwaitingReceive({ qty: 100 });

        await receive(ctx.incoming_slug, receiveBody(ctx, [{ qty: 30, batch: "B1" }, { qty: 20, batch: "B2" }]), RECEIVE_ACTOR);

        const receiptItems = await prisma.purchaseReceiptItem.findMany({ where: { po_id: ctx.po.po_id }, select: { item_stock_movement_id: true, stock_movement_id: true } });
        expect(receiptItems).toHaveLength(2);
        expect(receiptItems.every((row) => row.item_stock_movement_id !== null && row.stock_movement_id === null)).toBe(true);
        expect(new Set(receiptItems.map((row) => row.item_stock_movement_id)).size).toBe(2);
        const movements = await prisma.itemStockMovement.findMany({ where: { item_id: ctx.po.item_ids[0]! } });
        expect(movements).toHaveLength(2);
        expect(new Set(movements.map((row) => row.posting_group_id)).size).toBe(2);
        expect(movements.every((row) => row.stock_condition === "HOLD" && row.warehouse_id === ctx.po.qc_warehouse_id)).toBe(true);
        expect(await balance(ctx, ctx.po.qc_warehouse_id, "HOLD")).toBe("50");
        const events = await prisma.qCAuditEvent.findMany({ where: { incoming_id: ctx.incoming_id, event_type: "INCOMING_RECEIVED" } });
        expect(events).toHaveLength(2);
        expect(new Set(events.map((row) => row.posting_group_id)).size).toBe(2);
    });

    test("BR15: the delivery note data and the file kinds keep the delivery note names", async () => {
        const ctx = await seedAwaitingReceive({ qty: 10 });

        await receive(ctx.incoming_slug, { ...receiveBody(ctx, [{ qty: 10 }]), delivery_note_number: "SJ-NEW-1", delivery_note_date: "2026-01-01" }, RECEIVE_ACTOR);

        const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: ctx.incoming_id } });
        expect(incoming).toMatchObject({ delivery_note_number: "SJ-NEW-1", delivery_note_document_required: true, status: "QUANTITY_CHECK" });
        expect(incoming.delivery_note_date?.toISOString().slice(0, 10)).toBe("2026-01-01");
        expect(incoming).not.toHaveProperty("sj_number");
        const first = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming_id: ctx.incoming_id, event_type: "INCOMING_RECEIVED", idempotency_key: { not: null } } });
        expect(first.payload).toMatchObject({ delivery_note_number: "SJ-NEW-1", delivery_note_date: "2026-01-01" });
    });

    test("a replay of the same key returns the first result and posts nothing more", async () => {
        const ctx = await seedAwaitingReceive({ qty: 50 });
        const body = receiveBody(ctx, [{ qty: 50 }]);

        await receive(ctx.incoming_slug, body, RECEIVE_ACTOR);
        const again = await receive(ctx.incoming_slug, body, RECEIVE_ACTOR);

        expect(again.replayed).toBe(true);
        expect(await prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[0]! } })).toBe(1);
    });

    test("a fractional item-unit quantity of an RM line above 2 decimals is refused before any write", async () => {
        const ctx = await seedAwaitingReceive({ qty: 100 });
        await prisma.purchaseOrderItem.update({ where: { id: ctx.po.po_item_ids[0]! }, data: { item_unit_ratio_n: 1, item_unit_ratio_d: 3 } });

        await expect(receive(ctx.incoming_slug, receiveBody(ctx, [{ qty: 10 }]), RECEIVE_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });

        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[0]! } })).toBe(0);
    });

    test("a stale incoming version answers 409 STALE_VERSION and posts nothing", async () => {
        const ctx = await seedAwaitingReceive({ qty: 10 });

        await expect(receive(ctx.incoming_slug, { ...receiveBody(ctx, [{ qty: 10 }]), expected_version: ctx.version + 1 }, RECEIVE_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

        expect(await prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[0]! } })).toBe(0);
    });

    test("a receive without a delivery note file answers 400 QC_SJ_REQUIRED", async () => {
        const ctx = await seedAwaitingReceive({ qty: 10, documents: false });

        await expect(receive(ctx.incoming_slug, receiveBody(ctx, [{ qty: 10 }]), RECEIVE_ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });

        expect(await prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[0]! } })).toBe(0);
    });

    test("a quantity above 110% of the delivery note quantity is refused", async () => {
        const ctx = await seedAwaitingReceive({ qty: 100 });

        await expect(receive(ctx.incoming_slug, { ...receiveBody(ctx, [{ qty: 111 }]) }, RECEIVE_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_QUANTITY_MISMATCH" });
    });

    test("a QC Warehouse that lost the QC_INCOMING role is refused and posts nothing", async () => {
        const ctx = await seedAwaitingReceive({ qty: 10 });
        await prisma.warehouse.update({ where: { id: ctx.po.qc_warehouse_id }, data: { stock_role: "STANDARD" } });
        try {
            await expect(receive(ctx.incoming_slug, receiveBody(ctx, [{ qty: 10 }]), RECEIVE_ACTOR))
                .rejects.toMatchObject({ code: "WAREHOUSE_STOCK_ROLE_INVALID" });
            expect(await prisma.itemStockMovement.count({ where: { item_id: ctx.po.item_ids[0]! } })).toBe(0);
        } finally {
            await prisma.warehouse.update({ where: { id: ctx.po.qc_warehouse_id }, data: { stock_role: "QC_INCOMING" } });
        }
    });
});
