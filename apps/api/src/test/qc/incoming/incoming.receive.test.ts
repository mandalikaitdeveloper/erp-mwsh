import { afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as itemLedger from "../../../lib/item-stock-ledger.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadSupplierCoverage } from "../../../lib/purchase-coverage/coverage.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import type { ArrivalFilesInput } from "../../../modules/application/qc/incoming/internal/incoming-arrival-files.shared.js";
import { seedItemTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { seedMainWarehouses, shipItemPo } from "../qc-item.fixture.js";
import { cleanupDirectScenario, qtyAt } from "./incoming.direct.fixture.js";
import { jakartaDate, LOCAL_PURCHASE_KEYS, pdfFile, QC_INCOMING_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";

// S4-2b T11: `Terima Fisik` of an item incoming (QC-02..QC-04, QC-22, T7, BR3, BR4, BR9) with the same assertions as before on the
// ITEM flow. The stock assertion "HOLD at the QC warehouse" is the Q assertion of BR14 (flow.md → Main path (S4-2)): GOOD of the
// item at Q in the item ledger, one movement linked on the receipt item; nothing lands in HOLD or at the destination W1.
// The incoming comes from the real item shipment save (T8): the ship date moves to 2026-11-10 so the dates of the old cases hold.
beforeEach(cleanupDirectScenario);
afterEach(cleanupDirectScenario);

type Arrival = Awaited<ReturnType<typeof arrival>>;

const arrival = async (
    ordered: number[],
    ship: number[] = ordered.map(() => 60),
    over: { category?: "LOCAL" | "IMPORT" | "FRAGRANCE"; sj?: false; fileInput?: ArrivalFilesInput } = {},
) => {
    const w = await seedMainWarehouses();
    const po = await seedItemTrackingPo({ quantities: ordered, ...(over.category && { category: over.category }) });
    const { incoming: row, outcome } = await shipItemPo(po, {
        destination: w.w1.slug,
        items: po.po_item_slugs.map((slug, index) => ({ po_item_slug: slug, quantity: ship[index]! })),
        ...(over.sj !== false && { sj_number: `SJ-${crypto.randomUUID().slice(0, 6)}`, sj_date: jakartaDate() }),
        ...(over.fileInput && { fileInput: over.fileInput }),
    });
    await prisma.purchaseTrackingShipment.updateMany({ where: { slug: outcome.shipment.slug }, data: { shipped_on: new Date("2026-11-10T00:00:00.000Z") } });
    const incoming = await incomingService.detail(row.slug, SYSTEM_ACTOR);
    return { po, w, incoming, itemId: po.item_ids[0]! };
};
const packingListOnly = (): ArrivalFilesInput => ({ sj_files: [], packing_list_files: [pdfFile("pl.pdf", "pl")] });

const receiveInput = (a: Arrival, items: Array<{ index?: number; qty: number; batch?: string; reason?: string }>, overrides: Partial<{
    expected_version: number; expected_po_version: number; received_on: string; idempotency_key: string;
}> = {}) => ({
    expected_version: overrides.expected_version ?? a.incoming.version,
    expected_po_version: overrides.expected_po_version ?? a.incoming.po.version,
    idempotency_key: overrides.idempotency_key ?? crypto.randomUUID(),
    received_on: overrides.received_on ?? jakartaDate(),
    items: items.map((item) => ({
        po_item_slug: a.po.po_item_slugs[item.index ?? 0]!,
        received_qty: item.qty,
        ...(item.batch !== undefined && { supplier_batch: item.batch }),
        ...(item.reason !== undefined && { over_receipt_reason: item.reason }),
    })),
});

describe("QC receive into GOOD at Q (QC-02, QC-03, QC-04, BR14)", () => {
    test("receive 60 of PO 100 posts GOOD at Q and keeps 40 open", async () => {
        const a = await arrival([100], [60]);
        const { incoming: received, replayed } = await incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }]), SYSTEM_ACTOR);

        expect(replayed).toBe(false);
        expect(received.status).toBe("QUANTITY_CHECK");
        expect(received.version).toBe(a.incoming.version + 1);
        expect(received.received_on).toBe(jakartaDate());
        expect(received.po).toMatchObject({ status: "PARTIALLY_RECEIVED", version: a.incoming.po.version + 1 });
        expect(received.receipt?.receipt_number).toMatch(/^RCV-\d{6}-\d{6}$/);
        const lot = received.items?.[0]?.lots[0];
        expect(lot).toMatchObject({ received_qty: 60, accepted_qty: 60, hold_qty: 60, good_qty: 0, reject_qty: 0, counted_at: null });
        expect(lot?.lot_code).toMatch(/^LOT-\d{6}-\d{5}$/);
        expect(received.items?.[0]).toMatchObject({ allocated_qty: 0, received_qty: 60 });
        expect(received.summary).toMatchObject({ received_qty: 60, hold_qty: 60, supplier_open_qty: 40, lot_count: 1, counted_lot_count: 0 });

        // BR14: GOOD of the item at Q; nothing in HOLD and nothing at the destination W1 (QC-25).
        expect(await qtyAt(a.itemId, a.w.qc.id)).toBe(60);
        expect(await qtyAt(a.itemId, a.w.qc.id, "HOLD")).toBe(0);
        expect(await qtyAt(a.itemId, a.w.w1.id)).toBe(0);

        const receipt = await prisma.purchaseReceipt.findFirstOrThrow({ where: { po_id: a.po.po_id }, include: { items: true } });
        expect(receipt.warehouse_id).toBe(a.w.qc.id);
        expect(receipt.items.map((item) => Number(item.qty))).toEqual([60]);
        const movement = await prisma.itemStockMovement.findUniqueOrThrow({ where: { id: receipt.items[0]!.item_stock_movement_id! } });
        expect(movement).toMatchObject({ item_id: a.itemId, warehouse_id: a.w.qc.id, stock_condition: "GOOD" });
        expect(Number(movement.qty)).toBe(60);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: a.po.po_id } });
        // The operational destination of the PO stays the RM warehouse.
        expect(po.destination_warehouse_id).toBe(a.po.warehouse_id);
        const [coverage] = await loadSupplierCoverage(prisma, [a.po.po_id]);
        expect(coverage?.supplier_received_qty.toNumber()).toBe(60);
        expect(coverage?.active_incoming_qty.toNumber()).toBe(0);
        expect(coverage?.in_qc_qty.toNumber()).toBe(60);
        // The create also writes one ATTACHMENT_ADDED event for its Surat Jalan file; its place next to INCOMING_CREATED is not defined.
        expect(received.timeline?.map((event) => event.event_type).filter((type) => type !== "ATTACHMENT_ADDED")).toEqual(["INCOMING_CREATED", "INCOMING_RECEIVED"]);
    });

    test("full receive makes the PO RECEIVED while the lot stays HOLD", async () => {
        const a = await arrival([100], [100]);
        const { incoming: received } = await incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 100 }]), SYSTEM_ACTOR);
        expect(received.po.status).toBe("RECEIVED");
        expect(received.summary.hold_qty).toBe(100);
        expect(received.summary.supplier_open_qty).toBe(0);
    });

    test("different supplier batches stay separate lots with their own receipt items", async () => {
        const a = await arrival([100], [100]);
        const { incoming: received } = await incomingService.receive(a.incoming.slug, receiveInput(a, [
            { qty: 40, batch: "B-1" }, { qty: 60, batch: "B-2" },
        ]), SYSTEM_ACTOR);
        const lots = received.items?.[0]?.lots ?? [];
        expect(lots.map((lot) => [lot.supplier_batch, lot.hold_qty]).sort()).toEqual([["B-1", 40], ["B-2", 60]]);
        expect(new Set(lots.map((lot) => lot.receipt_item_slug)).size).toBe(2);
        expect(await qtyAt(a.itemId, a.w.qc.id)).toBe(100);
    });

    test("an item that did not arrive stays open on the PO and its allocation is released", async () => {
        const a = await arrival([100, 50], [100, 50]);
        const { incoming: received } = await incomingService.receive(a.incoming.slug, receiveInput(a, [{ index: 0, qty: 100 }]), SYSTEM_ACTOR);
        expect(received.items?.map((item) => item.allocated_qty)).toEqual([0, 0]);
        const coverage = await loadSupplierCoverage(prisma, [a.po.po_id]);
        const openById = new Map(coverage.map((row) => [row.po_item_id, row.open_qty.toNumber()]));
        expect(a.po.po_item_ids.map((id) => openById.get(id))).toEqual([0, 50]);
        expect(received.po.status).toBe("PARTIALLY_RECEIVED");
        expect(await prisma.purchaseReceiptItem.count({ where: { po_item_id: a.po.po_item_ids[1]! } })).toBe(0);
    });

    test("over-receipt follows the Purchase guard: reason above the remaining quantity, never above 110%", async () => {
        // The shipment room allows the PO quantity only (ARRIVAL_ROOM_EXCEEDED above it), so 10 ships and 11 arrive.
        const a = await arrival([10], [10]);
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 11 }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 12, reason: "Bonus supplier" }]), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_QUANTITY_MISMATCH", statusCode: 400 });
        const { incoming: received } = await incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 11, reason: "Bonus supplier" }]), SYSTEM_ACTOR);
        expect(received.summary.received_qty).toBe(11);
        const item = await prisma.purchaseReceiptItem.findFirstOrThrow({ where: { po_item_id: a.po.po_item_ids[0]! } });
        expect(item.over_receipt_reason).toBe("Bonus supplier");
    });

    test("received_on sets the receipt date and stock period and cannot be in the future or before the SJ date", async () => {
        const a = await arrival([10], [10]);
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 10 }], { received_on: jakartaDate(1) }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });
        await prisma.qCIncoming.update({ where: { slug: a.incoming.slug }, data: { sj_date: new Date(`${jakartaDate()}T00:00:00.000Z`) } });
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 10 }], { received_on: jakartaDate(-1) }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });
        const { incoming: received } = await incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 10 }]), SYSTEM_ACTOR);
        const receipt = await prisma.purchaseReceipt.findFirstOrThrow({ where: { po_id: a.po.po_id } });
        expect(received.received_on).toBe(jakartaDate());
        expect(receipt.receipt_date.toISOString().slice(0, 10)).toBe(jakartaDate());
    });
});

describe("QC receive idempotency, versions, and rollback (QC-22)", () => {
    test("an identical retry returns the first receipt; key reuse, stale versions, and a second receive are rejected", async () => {
        const a = await arrival([100], [60]);
        const input = receiveInput(a, [{ qty: 60 }]);
        const first = await incomingService.receive(a.incoming.slug, input, SYSTEM_ACTOR);
        const retry = await incomingService.receive(a.incoming.slug, input, SYSTEM_ACTOR);
        expect(retry.replayed).toBe(true);
        expect(retry.incoming.receipt?.slug).toBe(first.incoming.receipt?.slug);
        expect(await prisma.purchaseReceipt.count({ where: { po_id: a.po.po_id } })).toBe(1);
        expect(await qtyAt(a.itemId, a.w.qc.id)).toBe(60);
        await expect(incomingService.receive(a.incoming.slug, { ...input, items: [{ ...input.items[0]!, received_qty: 59 }] }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", statusCode: 409 });
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }], { expected_version: first.incoming.version, expected_po_version: first.incoming.po.version }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "QC_STATE_INVALID" });
    });

    test("stale Incoming or PO version changes nothing", async () => {
        const a = await arrival([100], [60]);
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }], { expected_version: a.incoming.version + 2 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }], { expected_po_version: a.incoming.po.version + 3 }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ code: "STALE_VERSION", statusCode: 409 });
        expect(await prisma.purchaseReceipt.count({ where: { po_id: a.po.po_id } })).toBe(0);
    });

    test("a failure after the stock posting rolls back the receipt, lot, GOOD balance at Q, and PO", async () => {
        const a = await arrival([100], [60]);
        const original = itemLedger.postItemStockEntries;
        const spy = spyOn(itemLedger, "postItemStockEntries").mockImplementationOnce(async (...args: Parameters<typeof original>) => {
            await original(...args);
            throw new Error("forced failure after posting");
        });
        try {
            await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }]), SYSTEM_ACTOR)).rejects.toThrow("forced failure after posting");
        } finally {
            spy.mockRestore();
        }
        expect(await prisma.purchaseReceipt.count({ where: { po_id: a.po.po_id } })).toBe(0);
        expect(await prisma.qCLot.count({ where: { incoming: { slug: a.incoming.slug } } })).toBe(0);
        expect(await qtyAt(a.itemId, a.w.qc.id)).toBe(0);
        expect(await prisma.itemStockMovement.count({ where: { item_id: a.itemId } })).toBe(0);
        const after = await incomingService.detail(a.incoming.slug, SYSTEM_ACTOR);
        expect(after).toMatchObject({ status: "AWAITING_RECEIPT", version: a.incoming.version, po: { version: a.incoming.po.version, status: "ORDERED" } });
        expect(after.items?.[0]?.allocated_qty).toBe(60);
    });

    test("receive needs the PO category receive key", async () => {
        const a = await arrival([100], [60], { category: "FRAGRANCE" });
        const localOnly = staffActor([...QC_INCOMING_KEYS, ...LOCAL_PURCHASE_KEYS]);
        await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }]), localOnly)).rejects.toMatchObject({ statusCode: 403 });
    });
});

// T7 (BR2, BR3): the posted Purchase receipt takes the six-digit form of its month.
describe("T7: six-digit Purchase receipt number", () => {
    afterEach(() => { setSystemTime(); });

    test("AC4: no sequence row of 202612 gives RCV-202612-000001 (17 characters)", async () => {
        setSystemTime(new Date("2026-12-02T03:00:00.000Z"));
        const a = await arrival([100], [60]);

        const { incoming: received } = await incomingService.receive(
            a.incoming.slug,
            receiveInput(a, [{ qty: 60 }], { received_on: "2026-12-02" }),
            SYSTEM_ACTOR,
        );

        expect(received.receipt?.receipt_number).toBe("RCV-202612-000001");
        expect(received.receipt?.receipt_number).toHaveLength(17);
    });

    test("AC7: RCV next_value 999999 gives RCV-YYYYMM-999999, the last number under the six-digit cap", async () => {
        const a = await arrival([100], [60]);
        const periodKey = jakartaDate().slice(0, 7).replace("-", "");
        const where = { document_type_period_key: { document_type: "RECEIPT" as const, period_key: periodKey } };
        const saved = await prisma.purchaseDocumentSequence.findUnique({ where });
        await prisma.purchaseDocumentSequence.upsert({ where, create: { ...where.document_type_period_key, next_value: 999_999 }, update: { next_value: 999_999 } });
        try {
            // The old 9999 cap would refuse this number; the six-digit cap issues it.
            const { incoming: received } = await incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }]), SYSTEM_ACTOR);

            expect(received.receipt?.receipt_number).toBe(`RCV-${periodKey}-999999`);
            expect(await prisma.purchaseReceipt.count({ where: { po_id: a.po.po_id } })).toBe(1);
        } finally {
            if (saved) await prisma.purchaseDocumentSequence.update({ where, data: { next_value: saved.next_value } });
            else await prisma.purchaseDocumentSequence.delete({ where });
        }
    });

    test("AC7: RCV next_value 1000000 gives 409 PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED and creates no receipt", async () => {
        const a = await arrival([100], [60]);
        const where = { document_type_period_key: { document_type: "RECEIPT" as const, period_key: jakartaDate().slice(0, 7).replace("-", "") } };
        const saved = await prisma.purchaseDocumentSequence.findUnique({ where });
        await prisma.purchaseDocumentSequence.upsert({ where, create: { ...where.document_type_period_key, next_value: 1_000_000 }, update: { next_value: 1_000_000 } });
        try {
            await expect(incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }]), SYSTEM_ACTOR))
                .rejects.toMatchObject({ statusCode: 409, code: "PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED", message: "Nomor receipt bulanan sudah habis" });

            expect(await prisma.purchaseReceipt.count({ where: { po_id: a.po.po_id } })).toBe(0);
            expect(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: a.po.po_id }, select: { status: true, version: true } }))
                .toEqual({ status: "ORDERED", version: a.incoming.po.version });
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
    const sjReceive = (a: Arrival, overrides: Record<string, unknown> = {}) => ({
        ...receiveInput(a, [{ qty: 60 }], { received_on: "2026-12-10" }),
        sj_number: "SJ-01",
        sj_date: "2026-12-08",
        sj_files: [pdfFile("sj.pdf", "sj-01")],
        ...overrides,
    });

    test("AC7: receives a Packing List only arrival with SJ data and one SJ file into QUANTITY_CHECK", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });

        const { incoming: received } = await incomingService.receive(a.incoming.slug, sjReceive(a), SYSTEM_ACTOR);

        expect(received.status).toBe("QUANTITY_CHECK");
        expect(received).toMatchObject({ sj_number: "SJ-01", sj_date: "2026-12-08" });
        const types = (received.attachments ?? []).map((file) => file.document_type).sort();
        expect(types).toEqual(["PACKING_LIST", "SURAT_JALAN"]);
    });

    test("AC8: refuses a receive without an SJ file, keeps AWAITING_RECEIPT, and stores no object", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });
        const put = spyOn(s3Lib, "putObject");
        const del = spyOn(s3Lib, "deleteObject");
        put.mockClear();
        del.mockClear();

        await expect(incomingService.receive(a.incoming.slug, sjReceive(a, { sj_files: undefined }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "QC_SJ_DOCUMENT_REQUIRED", details: [{ path: ["sj_files"] }] });

        const row = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: await idOf(a.incoming.slug) }, select: { status: true, sj_number: true, sj_date: true } });
        expect(row).toEqual({ status: "AWAITING_RECEIPT", sj_number: null, sj_date: null });
        expect(put).not.toHaveBeenCalled();
        expect(del).not.toHaveBeenCalled();
    });

    test("AC9: refuses an SJ file with an empty SJ number with a field error on sj_number", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });

        await expect(incomingService.receive(a.incoming.slug, sjReceive(a, { sj_number: "" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: ["sj_number"] }] });

        const row = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: await idOf(a.incoming.slug) }, select: { status: true } });
        expect(row.status).toBe("AWAITING_RECEIPT");
    });

    test("AC10: refuses a receive dated before the SJ date with the existing SJ date message", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });

        await expect(incomingService.receive(a.incoming.slug, sjReceive(a, { sj_date: "2026-12-11" }), SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_DATE_INVALID", message: "Tanggal terima tidak boleh sebelum tanggal SJ" });

        const row = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: await idOf(a.incoming.slug) }, select: { status: true } });
        expect(row.status).toBe("AWAITING_RECEIPT");
    });

    test("AC12: an actor with qc:incoming:receive and no qc:incoming:create receives with SJ data and stores the SJ file", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });
        const receiver = staffActor([PERMISSIONS.qc.incomingReceive, ...LOCAL_PURCHASE_KEYS]);

        const { incoming: received } = await incomingService.receive(a.incoming.slug, sjReceive(a), receiver);

        expect(received.status).toBe("QUANTITY_CHECK");
        expect((received.attachments ?? []).filter((file) => file.document_type === "SURAT_JALAN")).toHaveLength(1);
    });

    test("AC21: receives an incoming with stored SJ data and SJ file without new input", async () => {
        const a = await arrival([100], [60]);
        await prisma.qCIncoming.update({ where: { slug: a.incoming.slug }, data: { sj_number: "SJ-LEGACY" } });

        const { incoming: received } = await incomingService.receive(a.incoming.slug, receiveInput(a, [{ qty: 60 }]), SYSTEM_ACTOR);

        expect(received.status).toBe("QUANTITY_CHECK");
        expect(received.sj_number).toBe("SJ-LEGACY");
    });

    test("AB1: a Packing List sent with type Surat Jalan is accepted and the audit row carries the type", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });

        const { incoming: received } = await incomingService.receive(a.incoming.slug, sjReceive(a, {
            sj_files: [pdfFile("packing-list-as-sj.pdf", "packing list content")],
        }), SYSTEM_ACTOR);

        const sjFile = (received.attachments ?? []).find((file) => file.document_type === "SURAT_JALAN");
        expect(sjFile).toBeDefined();
        const audit = await prisma.qCAuditEvent.findFirstOrThrow({ where: { incoming_id: await idOf(a.incoming.slug), event_type: "INCOMING_RECEIVED" }, select: { payload: true, actor_email: true } });
        expect(audit.payload).toMatchObject({ sj_number: "SJ-01", sj_date: "2026-12-08", sj_attachments: [{ slug: sjFile!.slug, document_type: "SURAT_JALAN" }] });
        expect(audit.actor_email).toBe(SYSTEM_ACTOR.email);
    });

    test("AB3: the same key sent twice gives one receive and one SJ file; another file under that key is a conflict", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });
        const put = spyOn(s3Lib, "putObject");
        put.mockClear();
        const key = crypto.randomUUID();
        const body = sjReceive(a, { idempotency_key: key });

        const first = await incomingService.receive(a.incoming.slug, body, SYSTEM_ACTOR);
        const second = await incomingService.receive(a.incoming.slug, sjReceive(a, { idempotency_key: key }), SYSTEM_ACTOR);

        expect(first.replayed).toBe(false);
        expect(second.replayed).toBe(true);
        expect(second.incoming.slug).toBe(first.incoming.slug);
        expect(put).toHaveBeenCalledTimes(1);
        expect(await prisma.qCAttachment.count({ where: { incoming_id: await idOf(a.incoming.slug), document_type: "SURAT_JALAN" } })).toBe(1);

        await expect(incomingService.receive(a.incoming.slug, sjReceive(a, {
            idempotency_key: key, sj_files: [pdfFile("sj.pdf", "other bytes")],
        }), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.qCAttachment.count({ where: { incoming_id: await idOf(a.incoming.slug), document_type: "SURAT_JALAN" } })).toBe(1);
    });

    test("AB3: two parallel identical receives create one receive and one SJ attachment and delete the duplicate object", async () => {
        const a = await arrival([100], [60], { sj: false, fileInput: packingListOnly() });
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
                incomingService.receive(a.incoming.slug, sjReceive(a, { idempotency_key: key }), SYSTEM_ACTOR),
                incomingService.receive(a.incoming.slug, sjReceive(a, { idempotency_key: key }), SYSTEM_ACTOR),
            ]);

            expect(settled.filter((result) => !result.replayed)).toHaveLength(1);
            expect(settled.filter((result) => result.replayed)).toHaveLength(1);
            expect(settled[0]!.incoming.slug).toBe(settled[1]!.incoming.slug);
            expect(await prisma.purchaseReceipt.count({ where: { po_id: a.po.po_id } })).toBe(1);
            expect(await qtyAt(a.itemId, a.w.qc.id)).toBe(60);

            const sjFiles = await prisma.qCAttachment.findMany({
                where: { incoming_id: await idOf(a.incoming.slug), document_type: "SURAT_JALAN", deleted_at: null },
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
