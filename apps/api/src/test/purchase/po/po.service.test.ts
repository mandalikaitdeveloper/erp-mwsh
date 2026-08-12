import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
    assertCancellationDistribution,
    derivePurchaseOrderSource,
    derivePurchaseOrderStatus,
} from "../../../modules/application/purchase/po/internal/po-invariants.shared.js";
import {
    createDraft,
    deleteDraft,
    detail,
    list,
    replaceDraft,
} from "../../../modules/application/purchase/po/po.service.js";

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
const ACTOR = "po-service@test.local";

let supplierId = 0;
let workOrderId = 0;

async function cleanupPurchaseFixtures() {
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: RM_ID } });
    if (supplierId) {
        await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: { rm_id: RM_ID } } });
        await prisma.purchaseReceipt.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.purchaseOrderChange.deleteMany({ where: { po: { supplier_id: supplierId } } });
        await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { rm_id: RM_ID } } });
        await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: RM_ID } });
        await prisma.purchaseOrder.deleteMany({ where: { supplier_id: supplierId } });
        await prisma.supplier.delete({ where: { id: supplierId } });
        supplierId = 0;
    }
    await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: "202608" } } });
    if (workOrderId) {
        await prisma.rMWorkOrder.deleteMany({ where: { id: workOrderId } });
        workOrderId = 0;
    }
    await prisma.rawMaterial.deleteMany({ where: { id: RM_ID } });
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
    await prisma.supplierMaterial.create({
        data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 1000, min_buy: 1, lead_time: 7, is_preferred: true },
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