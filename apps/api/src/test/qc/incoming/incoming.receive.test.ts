import { afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as ledger from "../../../lib/stock-ledger.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { lotReferenceSelect, toLotReference } from "../../../modules/application/qc/internal/qc.shared.js";
import {
    balanceOf,
    cleanupQcIncoming,
    createInput,
    jakartaDate,
    jakartaPeriod,
    LOCAL_PURCHASE_KEYS,
    QC_INCOMING_KEYS,
    seedQcContext,
    staffActor,
    SYSTEM_ACTOR,
    type QcContext,
} from "./incoming.fixture.js";
import { createArrivalWithFile, pdfFile } from "./incoming.fixture.js";
import { attachReceiveDocuments } from "../qc.fixture.js";

beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

const arrival = async (ctx: QcContext, sjQty: number[] = ctx.po.po_item_slugs.map(() => 60)) => {
    const { incoming } = await incomingService.create(createInput(ctx, {
        items: ctx.po.po_item_slugs.map((slug, index) => ({ po_item_slug: slug, sj_qty: sjQty[index]! })),
    }), SYSTEM_ACTOR);
    // final-decision BR24: the legacy create holds no Packing List file, so the receive needs one.
    await attachReceiveDocuments(incoming.slug);
    return incoming;
};

const receiveInput = (ctx: QcContext, items: Array<{ index?: number; qty: number; batch?: string; reason?: string; confirm?: boolean; boxes?: Array<[count: number, content: number]> }>, overrides: Partial<{
    expected_version: number; expected_po_version: number; received_on: string; idempotency_key: string;
}> = {}) => ({
    expected_version: overrides.expected_version ?? 1,
    expected_po_version: overrides.expected_po_version ?? 1,
    idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
    received_on: overrides.received_on ?? jakartaDate(),
    items: items.map((item) => ({
        po_item_slug: ctx.po.po_item_slugs[item.index ?? 0]!,
        received_qty: item.qty,
        ...(item.batch !== undefined && { supplier_batch: item.batch }),
        ...(item.reason !== undefined && { over_receipt_reason: item.reason }),
        ...(item.confirm !== undefined && { confirm_over_tolerance: item.confirm }),
        ...(item.boxes && { packing_lines: item.boxes.map(([box_count, box_content_qty]) => ({ box_count, box_content_qty })) }),
    })),
});

describe("QC receive with the boxes of the Packing List (final-decision BR22)", () => {
    test("stores the lines of each lot in their order, and the detail shows them (AC26)", async () => {
        const ctx = await seedQcContext({ ordered: [3_100, 50] });
        const incoming = await arrival(ctx, [3_100, 50]);
        const input = receiveInput(ctx, [{ qty: 3_100, boxes: [[10, 200], [11, 100]] }, { index: 1, qty: 50 }]);
        const { incoming: received } = await incomingService.receive(incoming.slug, input, SYSTEM_ACTOR);

        const lotOf = (index: number) => received.items!.find((item) => item.po_item_slug === ctx.po.po_item_slugs[index])!.lots[0]!;
        expect(lotOf(0)).toMatchObject({ received_qty: 3_100, packing_lines: [{ box_count: 10, box_content_qty: 200 }, { box_count: 11, box_content_qty: 100 }] });
        expect(lotOf(1).packing_lines).toEqual([]);
        expect((await incomingService.detail(incoming.slug, SYSTEM_ACTOR)).items!.flatMap((item) => item.lots).flatMap((lot) => lot.packing_lines ?? [])).toHaveLength(2);

        // The same key with the same boxes is a replay; other boxes with the same total are another request (S11).
        expect((await incomingService.receive(incoming.slug, input, SYSTEM_ACTOR)).replayed).toBe(true);
        const other = { ...input, items: [{ ...input.items[0]!, packing_lines: [{ box_count: 31, box_content_qty: 100 }] }, input.items[1]!] };
        await expect(incomingService.receive(incoming.slug, other, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.qCLotBoxLine.count()).toBe(2);
    });

    test("the service refuses boxes with another total, and nothing is received (AB9)", async () => {
        const ctx = await seedQcContext({ ordered: [60] });
        const incoming = await arrival(ctx, [60]);
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60, boxes: [[3, 19]] }]), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        // Contents with three decimals would be stored rounded, so another total than the lot.
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60, boxes: [[3, 19.001]] }]), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 422 });
        expect(await prisma.qCLot.count({ where: { incoming: { slug: incoming.slug } } })).toBe(0);
    });
});

// The web app sends one row per item and batch from the box lines (final-decision BR54, BR55, api.md → Internal batch number).
describe("QC receive with a supplier batch per box line (final-decision BR54, BR55)", () => {
    const lotsOf = async (slug: string) => (await incomingService.detail(slug, SYSTEM_ACTOR)).items![0]!.lots
        .map((lot) => ({ supplier_batch: lot.supplier_batch, received_qty: lot.received_qty, packing_lines: lot.packing_lines }))
        .sort((left, right) => (left.supplier_batch ?? "").localeCompare(right.supplier_batch ?? ""));

    test("AC75: two batches of 20 box @ 25 give two lots of 500, each with its box line and batch", async () => {
        const ctx = await seedQcContext({ ordered: [1_000] });
        const incoming = await arrival(ctx, [1_000]);

        await incomingService.receive(incoming.slug, receiveInput(ctx, [
            { qty: 500, batch: "B-2411", boxes: [[20, 25]] }, { qty: 500, batch: "B-2412", boxes: [[20, 25]] },
        ]), SYSTEM_ACTOR);

        expect(await lotsOf(incoming.slug)).toEqual([
            { supplier_batch: "B-2411", received_qty: 500, packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
            { supplier_batch: "B-2412", received_qty: 500, packing_lines: [{ box_count: 20, box_content_qty: 25 }] },
        ]);
    });

    test("AC76: lot B-2411 has 750 with the box lines of 10 and 20 boxes, lot B-2412 has 250; Jumlah diterima is 1.000", async () => {
        const ctx = await seedQcContext({ ordered: [1_000] });
        const incoming = await arrival(ctx, [1_000]);

        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [
            { qty: 750, batch: "B-2411", boxes: [[10, 25], [20, 25]] }, { qty: 250, batch: "B-2412", boxes: [[10, 25]] },
        ]), SYSTEM_ACTOR);

        expect(received.summary.received_qty).toBe(1_000);
        expect(await lotsOf(incoming.slug)).toEqual([
            { supplier_batch: "B-2411", received_qty: 750, packing_lines: [{ box_count: 10, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
            { supplier_batch: "B-2412", received_qty: 250, packing_lines: [{ box_count: 10, box_content_qty: 25 }] },
        ]);
    });

    test("AC77: two box lines without a batch and without the mark give one lot of 1.000 without a batch", async () => {
        const ctx = await seedQcContext({ ordered: [1_000] });
        const incoming = await arrival(ctx, [1_000]);

        await incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 1_000, boxes: [[20, 25], [20, 25]] }]), SYSTEM_ACTOR);

        expect(await lotsOf(incoming.slug)).toEqual([
            { supplier_batch: null, received_qty: 1_000, packing_lines: [{ box_count: 20, box_content_qty: 25 }, { box_count: 20, box_content_qty: 25 }] },
        ]);
        expect(await prisma.qCLot.findMany({ where: { incoming: { slug: incoming.slug } }, select: { supplier_batch_internal: true } })).toEqual([{ supplier_batch_internal: false }]);
        expect(await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { internal_batch_number: true } })).toEqual({ internal_batch_number: null });
    });
});

describe("QC receive into HOLD (QC-02, QC-03, QC-04)", () => {
    test("receive 60 of PO 100 posts HOLD at the QC warehouse and keeps 40 open", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [60]);
        const { incoming: received, replayed } = await incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }]), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(received.status).toBe("QUANTITY_CHECK");
        expect(received.version).toBe(2);
        expect(received.received_on).toBe(jakartaDate());
        expect(received.po).toMatchObject({ status: "PARTIALLY_RECEIVED", version: 2 });
        expect(received.receipt?.receipt_number).toMatch(/^RCV-\d{6}-\d{6}$/);
        const lot = received.items?.[0]?.lots[0];
        expect(lot).toMatchObject({ received_qty: 60, accepted_qty: 60, hold_qty: 60, good_qty: 0, reject_qty: 0, counted_at: null });
        expect(lot?.lot_code).toMatch(/^LOT-\d{6}-\d{5}$/);
        expect(received.items?.[0]).toMatchObject({ allocated_qty: 0, received_qty: 60 });
        expect(received.summary).toMatchObject({ received_qty: 60, hold_qty: 60, supplier_open_qty: 40, lot_count: 1, counted_lot_count: 0 });

        const period = jakartaPeriod();
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", period)).toBe(60);
        // QC stock is not operational stock: nothing lands in GOOD or at the RM destination (QC-25).
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "GOOD", period)).toBeNull();
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.destination.id, "GOOD", period)).toBeNull();

        const receipt = await prisma.purchaseReceipt.findFirstOrThrow({ where: { po_id: ctx.po.po_id }, include: { items: true } });
        expect(receipt.warehouse_id).toBe(ctx.qcWarehouse.id);
        expect(receipt.items.map((item) => Number(item.qty))).toEqual([60]);
        const movement = await prisma.stockMovement.findUniqueOrThrow({ where: { id: receipt.items[0]!.stock_movement_id! } });
        expect(movement).toMatchObject({ location_id: ctx.qcWarehouse.id, stock_condition: "HOLD", type: "IN" });
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id } });
        // The operational destination of the PO stays the RM warehouse.
        expect(po.destination_warehouse_id).toBe(ctx.destination.id);
        const [coverage] = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(60);
        expect(coverage?.active_incoming_qty.toNumber()).toBe(0);
        expect(coverage?.in_qc_qty.toNumber()).toBe(60);
        // The create also writes one ATTACHMENT_ADDED event for its Surat Jalan file; its place next to INCOMING_CREATED is not defined.
        expect(received.timeline?.map((event) => event.event_type).filter((type) => type !== "ATTACHMENT_ADDED")).toEqual(["INCOMING_CREATED", "INCOMING_RECEIVED"]);
    });

    test("full receive makes the PO RECEIVED while the lot stays HOLD", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [100]);
        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 100 }]), SYSTEM_ACTOR);
        expect(received.po.status).toBe("RECEIVED");
        expect(received.summary.hold_qty).toBe(100);
        expect(received.summary.supplier_open_qty).toBe(0);
    });

    test("different supplier batches stay separate lots with their own receipt items", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [100]);
        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [
            { qty: 40, batch: "B-1" }, { qty: 60, batch: "B-2" },
        ]), SYSTEM_ACTOR);
        const lots = received.items?.[0]?.lots ?? [];
        expect(lots.map((lot) => [lot.supplier_batch, lot.hold_qty]).sort()).toEqual([["B-1", 40], ["B-2", 60]]);
        expect(new Set(lots.map((lot) => lot.receipt_item_slug)).size).toBe(2);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(100);
    });

    test("an item that did not arrive stays open on the PO and its allocation is released", async () => {
        const ctx = await seedQcContext({ ordered: [100, 50] });
        const incoming = await arrival(ctx, [100, 50]);
        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [{ index: 0, qty: 100 }]), SYSTEM_ACTOR);
        expect(received.items?.map((item) => item.allocated_qty)).toEqual([0, 0]);
        const coverage = await loadSupplierCoverage(prisma, [ctx.po.po_id]);
        const openById = new Map(coverage.map((row) => [row.po_item_id, row.open_qty.toNumber()]));
        expect(ctx.po.po_item_ids.map((id) => openById.get(id))).toEqual([0, 50]);
        expect(received.po.status).toBe("PARTIALLY_RECEIVED");
        expect(await prisma.purchaseReceiptItem.count({ where: { po_item_id: ctx.po.po_item_ids[1]! } })).toBe(0);
    });

    test("an incoming without a shipment compares with its allocated quantity: a reason above 10, a confirmation above 11 (receive-quantity-difference BR1-BR3)", async () => {
        const ctx = await seedQcContext({ ordered: [10] });
        const incoming = await arrival(ctx, [10]);
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 11 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 12, reason: "Bonus supplier" }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_RECEIVE_CONFIRMATION_REQUIRED", statusCode: 422, details: { items: [{ reference_qty: 10, received_qty: 12 }] } });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);

        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 12, reason: "Bonus supplier", confirm: true }]), SYSTEM_ACTOR);

        expect(received.summary.received_qty).toBe(12);
        const item = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_item_id: ctx.po.po_item_ids[0]! } });
        expect(item.over_receipt_reason).toBe("Bonus supplier");
    });

    test("receive-quantity-difference BR1: the receive stores the allocation of every item as its reference, also of an item that did not arrive", async () => {
        const ctx = await seedQcContext({ ordered: [100, 50] });
        const incoming = await arrival(ctx, [100, 50]);

        await incomingService.receive(incoming.slug, receiveInput(ctx, [{ index: 0, qty: 80 }]), SYSTEM_ACTOR);

        const items = await prisma.qCIncomingItem.findMany({
            where: { incoming: { slug: incoming.slug } }, orderBy: [{ created_at: "asc" }, { id: "asc" }],
            select: { po_item_id: true, receive_reference_qty: true, allocated_qty: true },
        });
        const byPoItem = new Map(items.map((item) => [item.po_item_id, [item.receive_reference_qty?.toNumber(), item.allocated_qty.toNumber()]]));
        expect(ctx.po.po_item_ids.map((id) => byPoItem.get(id))).toEqual([[100, 0], [50, 0]]);
    });

    test("received_on sets the receipt date and stock period and cannot be in the future or before the SJ date", async () => {
        const ctx = await seedQcContext({ ordered: [10] });
        const incoming = await arrival(ctx, [10]);
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 10 }], { received_on: jakartaDate(1) }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });
        await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { sj_date: new Date(`${jakartaDate()}T00:00:00.000Z`) } });
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 10 }], { received_on: jakartaDate(-1) }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });
        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 10 }]), SYSTEM_ACTOR);
        const receipt = await prisma.purchaseReceipt.findFirstOrThrow({ where: { po_id: ctx.po.po_id } });
        expect(received.received_on).toBe(jakartaDate());
        expect(receipt.receipt_date.toISOString().slice(0, 10)).toBe(jakartaDate());
    });
});

describe("QC receive idempotency, versions, and rollback (QC-22)", () => {
    test("an identical retry returns the first receipt; key reuse, stale versions, and a second receive are rejected", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [60]);
        const input = receiveInput(ctx, [{ qty: 60 }]);
        const first = await incomingService.receive(incoming.slug, input, SYSTEM_ACTOR);
        const retry = await incomingService.receive(incoming.slug, input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.incoming.receipt?.slug).toBe(first.incoming.receipt?.slug);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(60);
        await expect(incomingService.receive(incoming.slug, { ...input, items: [{ ...input.items[0]!, received_qty: 59 }] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }], { expected_version: 2, expected_po_version: 2 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("stale Incoming or PO version changes nothing", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [60]);
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }], { expected_version: 3 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }], { expected_po_version: 4 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
    });

    test("a failure after the stock posting rolls back the receipt, lot, HOLD balance, and PO", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [60]);
        const original = ledger.postStockEntries;
        const spy = spyOn(ledger, "postStockEntries").mockImplementationOnce(async (...args: Parameters<typeof original>) => {
            await original(...args);
            throw new Error("forced failure after posting");
        });
        try {
            await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }]), SYSTEM_ACTOR)).rejects.toThrow("forced failure after posting");
        } finally {
            spy.mockRestore();
        }
        expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
        expect(await prisma.qCLot.count({ where: { incoming: { slug: incoming.slug } } })).toBe(0);
        expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBeNull();
        expect(await prisma.stockMovement.count({ where: { entity_id: ctx.po.rm_ids[0]! } })).toBe(0);
        const after = await incomingService.detail(incoming.slug, SYSTEM_ACTOR);
        expect(after).toMatchObject({ status: "AWAITING_RECEIPT", version: 1, po: { version: 1, status: "ORDERED" } });
        expect(after.items?.[0]?.allocated_qty).toBe(60);
    });

    test("receive needs the PO category receive key", async () => {
        const ctx = await seedQcContext({ ordered: [100], category: "FRAGRANCE" });
        const incoming = await arrival(ctx, [60]);
        const localOnly = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
        await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }]), localOnly)).rejects.toMatchObject({ statusCode: 403 });
    });
});

// T7 (BR2, BR3): the posted Purchase receipt takes the six-digit form of its month.
describe("T7: six-digit Purchase receipt number", () => {
    afterEach(() => { setSystemTime(); });

    test("AC4: no sequence row of 202612 gives RCV-202612-000001 (17 characters)", async () => {
        setSystemTime(new Date("2026-12-02T03:00:00.000Z"));
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [60]);

        const { incoming: received } = await incomingService.receive(
            incoming.slug,
            receiveInput(ctx, [{ qty: 60 }], { received_on: "2026-12-02" }),
            SYSTEM_ACTOR,
        );

        expect(received.receipt?.receipt_number).toBe("RCV-202612-000001");
        expect(received.receipt?.receipt_number).toHaveLength(17);
    });

    test("AC7: RCV next_value 999999 gives RCV-YYYYMM-999999, the last number under the six-digit cap", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [60]);
        const periodKey = jakartaDate().slice(0, 7).replace("-", "");
        const where = { document_type_period_key: { document_type: "RECEIPT" as const, period_key: periodKey } };
        const saved = await prisma.purchaseDocumentSequence.findUnique({ where });
        await prisma.purchaseDocumentSequence.upsert({ where, create: { ...where.document_type_period_key, next_value: 999_999 }, update: { next_value: 999_999 } });
        try {
            // The old 9999 cap would refuse this number; the six-digit cap issues it.
            const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }]), SYSTEM_ACTOR);

            expect(received.receipt?.receipt_number).toBe(`RCV-${periodKey}-999999`);
            expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
        } finally {
            if (saved) await prisma.purchaseDocumentSequence.update({ where, data: { next_value: saved.next_value } });
            else await prisma.purchaseDocumentSequence.delete({ where });
        }
    });

    test("AC7: RCV next_value 1000000 gives 409 PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED and creates no receipt", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const incoming = await arrival(ctx, [60]);
        const where = { document_type_period_key: { document_type: "RECEIPT" as const, period_key: jakartaDate().slice(0, 7).replace("-", "") } };
        const saved = await prisma.purchaseDocumentSequence.findUnique({ where });
        await prisma.purchaseDocumentSequence.upsert({ where, create: { ...where.document_type_period_key, next_value: 1_000_000 }, update: { next_value: 1_000_000 } });
        try {
            await expect(incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }]), SYSTEM_ACTOR))
                .rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED", message: "Nomor receipt bulanan sudah habis" });

            expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(0);
            expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { status: true, version: true } }))
                .toEqual({ status: "ORDERED", version: 1 });
        } finally {
            if (saved) await prisma.purchaseDocumentSequence.update({ where, data: { next_value: saved.next_value } });
            else await prisma.purchaseDocumentSequence.delete({ where });
        }
    });
});

// Terima Fisik with the SJ data of the receive (BR3, BR4, BR9; api.md → Receive request; plan N2).
describe("QC receive with SJ data and SJ file (BR3, BR4, BR9)", () => {
    // The DTO of an incoming holds the slug; the row id comes from the database.
    const idOf = async (slug: string): Promise<string> => (await prisma.qCIncoming.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;
    const sjReceive = (ctx: QcContext, incoming: { version: number; po: { version: number } }, overrides: Record<string, unknown> = {}) => ({
        ...receiveInput(ctx, [{ qty: 60 }], { expected_version: incoming.version, expected_po_version: incoming.po.version, received_on: "2026-12-10" }),
        sj_number: "SJ-01",
        sj_date: "2026-12-08",
        sj_files: [pdfFile("sj.pdf", "sj-01")],
        ...overrides,
    });

    test("AC7: receives a Packing List only arrival with SJ data and one SJ file into QUANTITY_CHECK", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] } });

        const { incoming: received } = await incomingService.receive(incoming.slug, sjReceive(ctx, incoming), SYSTEM_ACTOR);

        expect(received.status).toBe("QUANTITY_CHECK");
        expect(received).toMatchObject({ sj_number: "SJ-01", sj_date: "2026-12-08" });
        const types = (received.attachments ?? []).map((file) => file.document_type).sort();
        expect(types).toEqual(["PACKING_LIST", "SURAT_JALAN"]);
    });

    const packingOnly = { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] };
    const sjOnly = { sj_files: [pdfFile("sj.pdf", "sj")] };

    test("AC32: a Packing List only arrival needs the SJ number, date, and file; a refusal stores nothing", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: packingOnly });

        const input = sjReceive(ctx, incoming, { sj_number: undefined, sj_date: undefined, sj_files: undefined });
        await expect(incomingService.receive(incoming.slug, input, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_SJ_REQUIRED", details: [{ path: ["sj_number"] }, { path: ["sj_date"] }] });
        const typed = { ...input, sj_number: "SJ-09", sj_date: "2026-12-08" };
        await expect(incomingService.receive(incoming.slug, typed, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "QC_SJ_REQUIRED", details: [{ path: ["sj_files"] }] });
        expect(await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incoming.slug }, select: { status: true, sj_number: true } })).toEqual({ status: "AWAITING_RECEIPT", sj_number: null });
        const { incoming: received } = await incomingService.receive(incoming.slug, { ...typed, sj_files: [pdfFile("sj.pdf", "sj-09")] }, SYSTEM_ACTOR);

        expect(received).toMatchObject({ status: "QUANTITY_CHECK", sj_number: "SJ-09", sj_date: "2026-12-08" });
        expect((received.attachments ?? []).map((file) => file.document_type).sort()).toEqual(["PACKING_LIST", "SURAT_JALAN"]);
        const audit = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming_id: await idOf(incoming.slug), event_type: "INCOMING_RECEIVED" }, select: { payload: true } });
        expect(audit.payload).toMatchObject({ sj_number: "SJ-09", sj_date: "2026-12-08", attachments: [{ document_type: "SURAT_JALAN" }] });
        const lot = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incoming.slug } }, select: lotReferenceSelect });
        expect(toLotReference(lot).sj_number).toBe("SJ-09");
    });

    test("AC33: an arrival with a Surat Jalan only is refused until a Packing List comes, and the stored SJ data stays", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_number: "SJ-07", files: sjOnly });
        const put = spyOn(s3Lib, "putObject");
        put.mockClear();
        const input = { ...sjReceive(ctx, incoming, { sj_number: undefined, sj_date: undefined, sj_files: undefined }), received_on: jakartaDate() };

        await expect(incomingService.receive(incoming.slug, input, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_PACKING_LIST_REQUIRED", details: [{ path: ["packing_list_files"] }] });
        expect(await prisma.qCIncoming.findUniqueOrThrow({ where: { id: await idOf(incoming.slug) }, select: { status: true } })).toEqual({ status: "AWAITING_RECEIPT" });
        expect(put).not.toHaveBeenCalled();

        const { incoming: received } = await incomingService.receive(incoming.slug, { ...input, packing_list_files: packingOnly.packing_list_files }, SYSTEM_ACTOR);
        expect(received).toMatchObject({ status: "QUANTITY_CHECK", sj_number: "SJ-07" });
        const packing = (received.attachments ?? []).find((file) => file.document_type === "PACKING_LIST");
        expect(packing?.title).toBe("Packing List SJ-07");
    });

    test("AB11: the same key with a file of another type is a conflict", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: packingOnly });
        const key = crypto.randomUUID();
        const file = pdfFile("extra.pdf", "extra");
        await incomingService.receive(incoming.slug, sjReceive(ctx, incoming, { idempotency_key: key, sj_files: [file] }), SYSTEM_ACTOR);

        await expect(incomingService.receive(incoming.slug, sjReceive(ctx, incoming, { idempotency_key: key, sj_files: [], packing_list_files: [file] }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("AC10: refuses a receive dated before the SJ date with the existing SJ date message", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] } });

        await expect(incomingService.receive(incoming.slug, sjReceive(ctx, incoming, { sj_date: "2026-12-11" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_DATE_INVALID", message: "Tanggal terima tidak boleh sebelum tanggal SJ" });

        const row = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: await idOf(incoming.slug) }, select: { status: true } });
        expect(row.status).toBe("AWAITING_RECEIPT");
    });

    test("AC12: an actor with qc:incoming:receive and no qc:incoming:create receives with SJ data and stores the SJ file", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] } });
        const receiver = staffActor([PERMISSIONS.qc.incomingReceive, ...LOCAL_PURCHASE_KEYS]);

        const { incoming: received } = await incomingService.receive(incoming.slug, sjReceive(ctx, incoming), receiver);

        expect(received.status).toBe("QUANTITY_CHECK");
        expect((received.attachments ?? []).filter((file) => file.document_type === "SURAT_JALAN")).toHaveLength(1);
    });

    test("AC21: receives an incoming with stored SJ data, SJ file, and Packing List without new input", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_number: "SJ-LEGACY", files: { sj_files: [pdfFile("sj.pdf", "legacy")], packing_list_files: [pdfFile("pl.pdf", "legacy-pl")] } });

        const { incoming: received } = await incomingService.receive(incoming.slug, receiveInput(ctx, [{ qty: 60 }], {
            expected_version: incoming.version, expected_po_version: incoming.po.version,
        }), SYSTEM_ACTOR);

        expect(received.status).toBe("QUANTITY_CHECK");
        expect(received.sj_number).toBe("SJ-LEGACY");
    });

    test("AB1: a Packing List sent with type Surat Jalan is accepted and the audit row carries the type", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] } });

        const { incoming: received } = await incomingService.receive(incoming.slug, sjReceive(ctx, incoming, {
            sj_files: [pdfFile("packing-list-as-sj.pdf", "packing list content")],
        }), SYSTEM_ACTOR);

        const sjFile = (received.attachments ?? []).find((file) => file.document_type === "SURAT_JALAN");
        expect(sjFile).toBeDefined();
        const audit = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming_id: await idOf(incoming.slug), event_type: "INCOMING_RECEIVED" }, select: { payload: true, actor_email: true } });
        expect(audit.payload).toMatchObject({ sj_number: "SJ-01", sj_date: "2026-12-08", attachments: [{ slug: sjFile!.slug, document_type: "SURAT_JALAN" }] });
        expect(audit.actor_email).toBe(SYSTEM_ACTOR.email);
    });

    test("AB3: the same key sent twice gives one receive and one SJ file; another file under that key is a conflict", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] } });
        const put = spyOn(s3Lib, "putObject");
        put.mockClear();
        const key = crypto.randomUUID();
        const body = sjReceive(ctx, incoming, { idempotency_key: key });

        const first = await incomingService.receive(incoming.slug, body, SYSTEM_ACTOR);
        const second = await incomingService.receive(incoming.slug, sjReceive(ctx, incoming, { idempotency_key: key }), SYSTEM_ACTOR);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect(second.incoming.slug).toBe(first.incoming.slug);
        expect(put).toHaveBeenCalledTimes(1);
        expect(await prisma.qCAttachment.count({ where: { incoming_id: await idOf(incoming.slug), document_type: "SURAT_JALAN" } })).toBe(1);

        await expect(incomingService.receive(incoming.slug, sjReceive(ctx, incoming, {
            idempotency_key: key, sj_files: [pdfFile("sj.pdf", "other bytes")],
        }), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.qCAttachment.count({ where: { incoming_id: await idOf(incoming.slug), document_type: "SURAT_JALAN" } })).toBe(1);
    });

    test("AB3: two parallel identical receives create one receive and one SJ attachment and delete the duplicate object", async () => {
        const ctx = await seedQcContext({ ordered: [100] });
        const { incoming } = await createArrivalWithFile(ctx, { sj_data: false, files: { sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] } });
        const put = spyOn(s3Lib, "putObject");
        const del = spyOn(s3Lib, "deleteObject");
        put.mockClear();
        del.mockClear();
        // Both requests store their object before either transaction starts, so both pass the early replay check.
        const stored: string[] = [];
        let releaseBoth!: () => void;
        const bothStored = new Promise<void>((resolve) => { releaseBoth = resolve; });
        put.mockImplementation(async (key: string) => {
            stored.push(key);
            if (stored.length === 2) releaseBoth();
            await bothStored;
        });
        del.mockImplementation(async () => {});
        const key = crypto.randomUUID();

        try {
            const settled = await Promise.all([
                incomingService.receive(incoming.slug, sjReceive(ctx, incoming, { idempotency_key: key }), SYSTEM_ACTOR),
                incomingService.receive(incoming.slug, sjReceive(ctx, incoming, { idempotency_key: key }), SYSTEM_ACTOR),
            ]);

            expect(settled.filter((result) => !result.replayed)).toHaveLength(1);
            expect(settled.filter((result) => result.replayed)).toHaveLength(1);
            expect(settled[0]!.incoming.slug).toBe(settled[1]!.incoming.slug);
            expect(await prisma.purchaseReceipt.count({ where: { po_id: ctx.po.po_id } })).toBe(1);
            expect(await balanceOf(ctx.po.rm_ids[0]!, ctx.qcWarehouse.id, "HOLD", jakartaPeriod())).toBe(60);

            const sjFiles = await prisma.qCAttachment.findMany({
                where: { incoming_id: await idOf(incoming.slug), document_type: "SURAT_JALAN", deleted_at: null },
                select: { file_key: true },
            });
            expect(sjFiles).toHaveLength(1);
            expect(stored).toHaveLength(2);
            // The losing request deletes exactly the object it stored; the kept object stays in the attachment.
            expect(del.mock.calls.map(([deletedKey]) => deletedKey)).toEqual(stored.filter((storedKey) => storedKey !== sjFiles[0]!.file_key));
        } finally {
            put.mockImplementation(async () => {});
            del.mockImplementation(async () => {});
        }
    });
});
