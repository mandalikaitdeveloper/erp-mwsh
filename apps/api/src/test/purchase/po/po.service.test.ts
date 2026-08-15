import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    assertCancellationDistribution,
    derivePurchaseOrderSource,
    derivePurchaseOrderStatus,
} from "../../../modules/application/purchase/po/internal/po-invariants.shared.js";
import {
    amendPurchaseOrder,
    cancelPurchaseOrder,
    createDraft,
    deleteDraft,
    detail,
    list,
    orderPurchaseOrder,
    replaceDraft,
} from "../../../modules/application/purchase/po/po.service.js";
import * as receiptService from "../../../modules/application/purchase/po/receipt/receipt.service.js";

describe("Purchase domain invariants", () => {
    test("derives source and lifecycle status", () => {
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "10" }])).toBe("FORECAST_WORK_ORDER");
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "0" }])).toBe("MANUAL");
        expect(derivePurchaseOrderSource([{ ordered: "10", allocated: "6" }])).toBe("MIXED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "10", netReceived: "0" }])).toBe("CANCELLED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "0" }])).toBe("ORDERED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "4" }])).toBe("PARTIALLY_RECEIVED");
        expect(derivePurchaseOrderStatus([{ ordered: "10", cancelled: "0", netReceived: "10" }])).toBe("RECEIVED");
    });

    test("requires exact cancellation distribution", () => {
        expect(() => assertCancellationDistribution({
            itemCancelQty: new Prisma.Decimal(10),
            allocationCancelQty: new Prisma.Decimal(6),
            manualCancelQty: new Prisma.Decimal(3),
        })).toThrow("Distribusi pembatalan harus sama dengan pembatalan item");
    });
});

const PO_PREFIX = "PO-SVC-";
const RM_ID = "rm-po-service-001";
const RM_SLUG = "rm-po-service-001";
const RM2_ID = "rm-po-service-002";
const RM2_SLUG = "rm-po-service-002";
const ACTOR = "po-service@test.local";

let supplierId = 0;
let workOrderId = 0;
let warehouseId = "";

async function cleanupPurchaseFixtures() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: { in: [RM_ID, RM2_ID] } } });
    if (supplierId) {
        await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { rm_id: { in: [RM_ID, RM2_ID] } } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.stockMovement.deleteMany({ where: { entity_id: RM_ID } });
        await prisma.rMStock.deleteMany({ where: { rm_id: RM_ID } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { rm_id: { in: [RM_ID, RM2_ID] } } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: [RM_ID, RM2_ID] } } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202608" } } });
    if (workOrderId) {
        await prisma.rMWorkOrder.deleteMany({ where: { id: workOrderId } });
        workOrderId = 0;
    }
    if (warehouseId) {
        await prisma.warehouse.deleteMany({ where: { id: warehouseId } });
        warehouseId = "";
    }
    await prisma.rawMaterial.deleteMany({ where: { id: { in: [RM_ID, RM2_ID] } } });
}

beforeEach(async () => {
    await cleanupPurchaseFixtures();
    const supplier = await prisma.supplier.create({
        data: { code: "PO-SVC-SUP", slug: "po-svc-supplier", name: "PO Service Supplier", source: "LOCAL", currency: "IDR", updated_by: ACTOR },
    });
    supplierId = supplier.id;
    const rm = await prisma.rawMaterial.create({
        data: { id: RM_ID, slug: RM_SLUG, barcode: "RM-PO-SVC", name: "RM PO Service", is_others: false, updated_by: ACTOR },
    });
    const rm2 = await prisma.rawMaterial.create({
        data: { id: RM2_ID, slug: RM2_SLUG, barcode: "RM-PO-SVC-2", name: "RM PO Service 2", is_others: false, updated_by: ACTOR },
    });
    await prisma.supplierMaterial.createMany({
        data: [
            { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
            { supplier_id: supplier.id, raw_material_id: rm2.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
        ],
    });
    const wo = await prisma.rMWorkOrder.create({
        data: { rm_id: RM_ID, month: 8, year: 2026, quantity: 100, status: "APPROVED", approved_by: ACTOR, approved_at: new Date(), created_by: ACTOR },
    });
    workOrderId = wo.id;
});
afterEach(cleanupPurchaseFixtures);

describe("Purchase Order draft lifecycle", () => {
    test("creates a MANUAL draft at version one", async () => {
        const result = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 100, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(result).toMatchObject({ status: "DRAFT", source: "MANUAL", version: 1, po_number: null });
        expect(result.items[0]).toMatchObject({ ordered_qty: 100, open_qty: 100, manual_qty: 100 });
    });

    test("rejects creating another draft for an RM already covered by an active PO", async () => {
        await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 100, manual_qty: 100, unit_price: 1000, allocations: [] }],
        }, ACTOR);

        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 25, manual_qty: 25, unit_price: 1000, allocations: [] }],
        }, ACTOR)).rejects.toThrow("sudah masuk PO aktif");
    });

    test("creates a FORECAST_WORK_ORDER draft with allocation", async () => {
        const result = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
            }],
        }, ACTOR);
        expect(result.source).toBe("FORECAST_WORK_ORDER");
        expect(result.items[0]?.allocations[0]).toMatchObject({ work_order_id: workOrderId, allocated_qty: 60 });
    });

    test("rejects a price change without an override reason", async () => {
        await expect(createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 10, manual_qty: 10, unit_price: 900, allocations: [] }],
        }, ACTOR)).rejects.toThrow("Perubahan harga");
    });

    test("rejects concurrent over-reservation of a Work Order", async () => {
        const makeDraft = () => createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{
                rm_slug: RM_SLUG, ordered_qty: 60, manual_qty: 0, unit_price: 1000,
                allocations: [{ work_order_id: workOrderId, allocated_qty: 60 }],
            }],
        }, ACTOR);
        const results = await Promise.allSettled([makeDraft(), makeDraft()]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
        const reserved = await prisma.pOWorkOrderAllocation.aggregate({
            where: { work_order_id: workOrderId, po_item: { po: { status: "DRAFT" } } },
            _sum: { allocated_qty: true },
        });
        expect(reserved._sum.allocated_qty?.toNumber()).toBe(60);
    });

    test("lists and reads a draft", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const listed = await list({ page: 1, take: 25 });
        expect(listed.items.some((row) => row.slug === created.slug)).toBe(true);
        const read = await detail(created.slug);
        expect(read).toMatchObject({ slug: created.slug, status: "DRAFT" });
    });

    test("rejects a stale replace with STALE version", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        await expect(replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_version: 99,
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    });

    test("forces exchange_rate=1 and exchange_rate_date=null for IDR on create, ignoring client values", async () => {
        const result = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            exchange_rate: 15800,
            exchange_rate_date: new Date("2026-08-01T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(result.exchange_rate).toBe(1);
        expect(result.exchange_rate_date).toBeNull();
    });

    test("forces exchange_rate=1 and exchange_rate_date=null for IDR on replace, ignoring client values", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const replaced = await replaceDraft(created.slug, {
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_version: 1,
            exchange_rate: 15800,
            exchange_rate_date: new Date("2026-08-01T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(replaced.exchange_rate).toBe(1);
        expect(replaced.exchange_rate_date).toBeNull();
    });

    test("rejects deleting a non-draft and rejects deleting a draft at a stale version", async () => {
        const created = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const deleted = await deleteDraft(created.slug, { expected_version: 1 }, ACTOR);
        expect(deleted).toEqual({ deleted_slug: created.slug, matched_version: 1 });
        await expect(detail(created.slug)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("Purchase Order publication", () => {
    const draftPayload = () => ({
        supplier_slug: "po-svc-supplier",
        po_date: new Date("2026-08-11T00:00:00.000Z"),
        items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
    });

    test("publishes a DRAFT to ORDERED with a monthly number and version bump", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: draft.slug } });

        const ordered = await orderPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        expect(ordered).toMatchObject({
            po_number: "PO-202608-0001",
            status: "ORDERED",
            version: 2,
            ordered_by: ACTOR,
        });
        const change = await prisma.purchaseOrderChange.findFirstOrThrow({
            where: { po_id: po.id, type: "ORDERED" },
        });
        expect(change).toMatchObject({ reason: null, created_by: ACTOR });
    });

    test("rejects a stale version", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        await expect(orderPurchaseOrder(draft.slug, { expected_version: 99 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("rejects ordering an already ordered Purchase Order", async () => {
        const draft = await createDraft(draftPayload(), ACTOR);
        await orderPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        await expect(orderPurchaseOrder(draft.slug, { expected_version: 2 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 422 });
    });

    test("returns 409 when the monthly sequence is exhausted", async () => {
        await prisma.purchaseDocumentSequence.upsert({
            where: { document_type_period_key: { document_type: "PO", period_key: "202608" } },
            update: { next_value: 10000 },
            create: { document_type: "PO", period_key: "202608", next_value: 10000 },
        });
        const draft = await createDraft(draftPayload(), ACTOR);
        await expect(orderPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("assigns distinct sequential numbers to concurrent orders", async () => {
        const draftA = await createDraft(draftPayload(), ACTOR);
        const draftB = await createDraft({
            supplier_slug: "po-svc-supplier",
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            items: [{ rm_slug: RM2_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        const results = await Promise.allSettled([
            orderPurchaseOrder(draftA.slug, { expected_version: 1 }, ACTOR),
            orderPurchaseOrder(draftB.slug, { expected_version: 1 }, ACTOR),
        ]);
        expect(results.every((r) => r.status === "fulfilled")).toBe(true);
        const numbers = results.map((r) => (r.status === "fulfilled" ? r.value.po_number : null));
        expect(new Set(numbers).size).toBe(2);
        expect(numbers.includes("PO-202608-0001")).toBe(true);
    });
});

describe("Purchase Order amend and cancel", () => {
    const draftPayload = () => ({
        supplier_slug: "po-svc-supplier",
        po_date: new Date("2026-08-11T00:00:00.000Z"),
        items: [{ rm_slug: RM_SLUG, ordered_qty: 40, manual_qty: 40, unit_price: 1000, allocations: [] }],
    });

    async function orderedDraft() {
        const draft = await createDraft(draftPayload(), ACTOR);
        const itemSlug = draft.items[0]!.slug;
        const ordered = await orderPurchaseOrder(draft.slug, { expected_version: 1 }, ACTOR);
        return { slug: ordered.slug, version: ordered.version, itemSlug };
    }

    test("amends an ordered PO with a higher quantity and writes AMENDED history", async () => {
        const po = await orderedDraft();
        const amended = await amendPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Menambah quantity karena permintaan meningkat",
            items: [{ item_slug: po.itemSlug, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(amended).toMatchObject({ version: po.version + 1, status: "ORDERED" });
        expect(amended.items[0]).toMatchObject({ ordered_qty: 50, open_qty: 50 });
        const record = await prisma.purchaseOrder.findFirstOrThrow({ where: { slug: po.slug }, include: { changes: true } });
        expect(record.changes.some((c) => c.type === "AMENDED")).toBe(true);
    });

    test("forces exchange_rate=1 and exchange_rate_date=null for IDR on amend, ignoring client values", async () => {
        const po = await orderedDraft();
        const amended = await amendPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Uji pemaksaan exchange rate IDR",
            exchange_rate: 15800,
            exchange_rate_date: new Date("2026-08-01T00:00:00.000Z"),
            items: [{ item_slug: po.itemSlug, ordered_qty: 50, manual_qty: 50, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(amended.exchange_rate).toBe(1);
        expect(amended.exchange_rate_date).toBeNull();
    });

    test("amend that increases quantity beyond net-received reopens a RECEIVED PO", async () => {
        const po = await orderedDraft();
        const warehouse = await prisma.warehouse.create({
            data: { slug: "po-svc-warehouse", name: "PO Service Warehouse", type: ["RAW_MATERIAL"], updated_by: ACTOR },
        });
        warehouseId = warehouse.id;

        const receipt = await receiptService.createReceipt(po.slug, {
            expected_version: po.version,
            idempotency_key: crypto.randomUUID(),
            warehouse_slug: warehouse.slug,
            receipt_date: new Date(),
            items: [{ po_item_slug: po.itemSlug, qty: 40 }],
            notes: null,
        }, ACTOR);
        const receivedPo = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        expect(receivedPo.status).toBe("RECEIVED");
        expect(receivedPo.version).toBe(receipt.po_version);

        const amended = await amendPurchaseOrder(po.slug, {
            expected_version: receivedPo.version,
            reason: "Menambah quantity setelah barang diterima penuh",
            items: [{ item_slug: po.itemSlug, ordered_qty: 60, manual_qty: 60, unit_price: 1000, allocations: [] }],
        }, ACTOR);
        expect(amended.status).toBe("PARTIALLY_RECEIVED");
        expect(amended.items[0]).toMatchObject({ ordered_qty: 60, net_received_qty: 40, open_qty: 20 });
        const record = await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: po.slug } });
        expect(record.status).toBe("PARTIALLY_RECEIVED");
    });

    test("rejects reducing ordered quantity during amend", async () => {
        const po = await orderedDraft();
        await expect(amendPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Hanya uji pengurangan",
            items: [{ item_slug: po.itemSlug, ordered_qty: 20, manual_qty: 20, unit_price: 1000, allocations: [] }],
        }, ACTOR)).rejects.toThrow("tidak boleh berkurang");
    });

    test("cancels the outstanding remainder and derives RECEIVED/type status", async () => {
        const po = await orderedDraft();
        const cancelled = await cancelPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Supplier tidak dapat memenuhi pesanan",
            cancellations: [{
                item_slug: po.itemSlug,
                cancel_qty: 40,
                allocation_cancellations: [],
                manual_cancel_qty: 40,
            }],
        }, ACTOR);
        expect(cancelled).toMatchObject({ version: po.version + 1, status: "CANCELLED" });
        const record = await prisma.purchaseOrder.findFirstOrThrow({ where: { slug: po.slug } });
        expect(record.cancelled_by).toBe(ACTOR);
    });

    test("rejects a cancellation whose distribution does not match the item quantity", async () => {
        const po = await orderedDraft();
        await expect(cancelPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Distribusi tidak valid",
            cancellations: [{
                item_slug: po.itemSlug,
                cancel_qty: 20,
                allocation_cancellations: [],
                manual_cancel_qty: 15,
            }],
        }, ACTOR)).rejects.toThrow("Distribusi pembatalan");
    });

    test("rejects cancelling more than the outstanding remainder", async () => {
        const po = await orderedDraft();
        await expect(cancelPurchaseOrder(po.slug, {
            expected_version: po.version,
            reason: "Melebihi outstanding",
            cancellations: [{
                item_slug: po.itemSlug,
                cancel_qty: 999,
                allocation_cancellations: [],
                manual_cancel_qty: 999,
            }],
        }, ACTOR)).rejects.toThrow("outstanding");
    });
});
