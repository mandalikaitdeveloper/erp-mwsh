import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { receive } from "../../../modules/application/qc/incoming/incoming.receive.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { cleanupItemQcPos, seedItemOrderedPo } from "../../purchase/po/po-item-qc.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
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

// Main's `receiveInput` rows of the deleted `incoming.receive.test.ts`: the fixture body has the quantity and the batch only, so this
// adds the over-receipt reason, the confirmation, and the box lines. The fixture Incoming has no shipment: its reference is the allocation.
type ReceiveRow = { index?: number; qty: number; batch?: string; reason?: string; confirm?: boolean; boxes?: Array<[count: number, content: number]> };
const bodyOf = (ctx: AwaitingReceive, rows: ReceiveRow[]) => ({
    ...receiveBody(ctx, []),
    items: rows.map((row) => ({
        po_item_slug: ctx.po.po_item_slugs[row.index ?? 0]!,
        received_qty: row.qty,
        ...(row.batch !== undefined && { supplier_batch: row.batch }),
        ...(row.reason !== undefined && { over_receipt_reason: row.reason }),
        ...(row.confirm !== undefined && { confirm_over_tolerance: row.confirm }),
        ...(row.boxes && { packing_lines: row.boxes.map(([box_count, box_content_qty]) => ({ box_count, box_content_qty })) }),
    })),
});

// The web app sends one row per item and batch from the box lines (final-decision BR54, BR55, api.md → Internal batch number).
describe("QC receive with a supplier batch per box line on items (final-decision BR54, BR55)", () => {
    const lotsOf = async (slug: string) => (await incomingService.detail(slug, SYSTEM_ACTOR)).items![0]!.lots
        .map((lot) => ({ supplier_batch: lot.supplier_batch, received_qty: lot.received_qty, packing_lines: lot.packing_lines }))
        .sort((left, right) => (left.supplier_batch ?? "").localeCompare(right.supplier_batch ?? ""));

    test("AC75: two batches of 20 box @ 25 give two lots of 500, each with its box line and batch", async () => {
        const ctx = await seedAwaitingReceive({ qty: 1_000 });

        await receive(ctx.incoming_slug, bodyOf(ctx, [
            { qty: 500, batch: "B-2411", boxes: [[20, 25]] }, { qty: 500, batch: "B-2412", boxes: [[20, 25]] },
        ]), RECEIVE_ACTOR);

        expect(await lotsOf(ctx.incoming_slug)).toEqual([
            { supplier_batch: "B-2411", received_qty: 500, packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
            { supplier_batch: "B-2412", received_qty: 500, packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
        ]);
    });

    test("AC76: lot B-2411 has 750 with the box lines of 10 and 20 boxes, lot B-2412 has 250; Jumlah diterima is 1.000", async () => {
        const ctx = await seedAwaitingReceive({ qty: 1_000 });

        const { incoming: received } = await receive(ctx.incoming_slug, bodyOf(ctx, [
            { qty: 750, batch: "B-2411", boxes: [[10, 25], [20, 25]] }, { qty: 250, batch: "B-2412", boxes: [[10, 25]] },
        ]), RECEIVE_ACTOR);

        expect(received.summary.received_qty).toBe(1_000);
        expect(await lotsOf(ctx.incoming_slug)).toEqual([
            { supplier_batch: "B-2411", received_qty: 750, packing_lines: [{ box_count: 10, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
            { supplier_batch: "B-2412", received_qty: 250, packing_lines: [{ box_count: 10, box_content_qty: 25 }] },
        ]);
    });

    test("AC77: two box lines without a batch and without the mark give one lot of 1.000 without a batch", async () => {
        const ctx = await seedAwaitingReceive({ qty: 1_000 });

        await receive(ctx.incoming_slug, bodyOf(ctx, [{ qty: 1_000, boxes: [[20, 25], [20, 25]] }]), RECEIVE_ACTOR);

        expect(await lotsOf(ctx.incoming_slug)).toEqual([
            { supplier_batch: null, received_qty: 1_000, packing_lines: [{ box_count: 20, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
        ]);
        expect(await prisma.qCLot.findMany({ where: { incoming_id: ctx.incoming_id }, select: { supplier_batch_internal: true } })).toEqual([{ supplier_batch_internal: false }]);
        expect(await prisma.qCIncoming.findUniqueOrThrow({ where: { id: ctx.incoming_id }, select: { internal_batch_number: true } })).toEqual({ internal_batch_number: null });
    });
});

describe("QC receive reference on items (receive-quantity-difference BR1-BR3)", () => {
    test("an incoming without a shipment compares with its allocated quantity: a reason above 10, a confirmation above 11 (receive-quantity-difference BR1-BR3)", async () => {
        const ctx = await seedAwaitingReceive({ qty: 10 });

        await expect(receive(ctx.incoming_slug, bodyOf(ctx, [{ qty: 11 }]), RECEIVE_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        await expect(receive(ctx.incoming_slug, bodyOf(ctx, [{ qty: 12, reason: "Bonus supplier" }]), RECEIVE_ACTOR))
            .rejects.toMatchObject({ code: "QC_RECEIVE_CONFIRMATION_REQUIRED", statusCode: 422, details: { items: [{ reference_qty: 10, received_qty: 12 }] } });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);

        const { incoming: received } = await receive(ctx.incoming_slug, bodyOf(ctx, [{ qty: 12, reason: "Bonus supplier", confirm: true }]), RECEIVE_ACTOR);

        expect(received.summary.received_qty).toBe(12);
        const item = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_item_id: ctx.po.po_item_ids[0]! } });
        expect(item.over_receipt_reason).toBe("Bonus supplier");
    });

    test("receive-quantity-difference BR1: the receive stores the allocation of every item as its reference, also of an item that did not arrive", async () => {
        const po = await seedItemOrderedPo([100, 50]);
        const ctx = await seedAwaitingReceive({ qty: 100, po });
        // The fixture allocates line 0 only; the second item of the same Incoming allocates 50 of line 1.
        await prisma.qCIncomingItem.create({
            data: {
                slug: `qrc-in-item-${crypto.randomUUID().slice(0, 8)}`, incoming_id: ctx.incoming_id, po_id: po.po_id, po_item_id: po.po_item_ids[1]!,
                item_id: po.item_ids[1]!, item_type: "RM", delivery_note_qty: 50, allocated_qty: 50, destination_warehouse_id: po.warehouse_id, destination_kind: "RM",
            },
        });

        await receive(ctx.incoming_slug, bodyOf(ctx, [{ index: 0, qty: 80 }]), RECEIVE_ACTOR);

        const items = await prisma.qCIncomingItem.findMany({
            where: { incoming_id: ctx.incoming_id }, orderBy: [{ created_at: "asc" }, { id: "asc" }],
            select: { po_item_id: true, receive_reference_qty: true, allocated_qty: true },
        });
        const byPoItem = new Map(items.map((item) => [item.po_item_id, [item.receive_reference_qty?.toNumber(), item.allocated_qty.toNumber()]]));
        expect(po.po_item_ids.map((id) => byPoItem.get(id))).toEqual([[100, 0], [50, 0]]);
    });
});
