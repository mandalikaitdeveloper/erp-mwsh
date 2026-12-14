import prisma from "../../../../config/prisma.js";
import { nextPurchaseReceiptNumber } from "../../../../lib/purchase-coverage/coverage.js";
import { derivePurchaseOrderStatusFromDb } from "../../../../modules/application/purchase/internal/purchase-order.shared.js";

// Fixture of the amend suites on item lines (S4-1 plan T11). A receipt of an item line posts no stock in S4-1
// (the item ledger is S4-2, BR14), so the receipt row carries no stock movement. Test code only.
const ACTOR = "po-amend-item-fixture@test.local";

/** A receipt of `qty` on one PO line in the line unit: the receipt rows and the derived PO status, version + 1. */
export async function seedItemReceipt(po: { poId: string; poItemId: string; warehouseId: string }, qty: number): Promise<number> {
    return prisma.$transaction(async (tx) => {
        const current = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.poId }, select: { version: true } });
        const version = current.version + 1;
        const receiptDate = new Date();
        const receipt = await tx.purchaseReceipt.create({
            data: {
                slug: `receipt-${crypto.randomUUID()}`,
                receipt_number: await nextPurchaseReceiptNumber(tx, new Date(Date.UTC(receiptDate.getUTCFullYear(), receiptDate.getUTCMonth(), 1))),
                po_id: po.poId, warehouse_id: po.warehouseId, type: "RECEIPT", receipt_date: receiptDate,
                idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64), po_version: version, created_by: ACTOR,
            },
        });
        await tx.purchaseReceiptItem.create({
            data: { slug: `receipt-item-${crypto.randomUUID()}`, receipt_id: receipt.id, po_id: po.poId, po_item_id: po.poItemId, type: "RECEIPT", qty, created_by: ACTOR },
        });
        await tx.purchaseOrder.update({ where: { id: po.poId }, data: { status: await derivePurchaseOrderStatusFromDb(tx, po.poId), version, updated_by: ACTOR } });
        return version;
    });
}

/** A shipment of `quantity` on one PO line (BR24 reads the shipment item rows of the line). */
export async function seedItemShipment(po: { poId: string; poItemId: string }, quantity: number): Promise<void> {
    const shipment = await prisma.purchaseTrackingShipment.create({
        data: { slug: `ship-${crypto.randomUUID()}`, po_id: po.poId, transport_method: "SEA", created_by: ACTOR, updated_by: ACTOR },
    });
    await prisma.purchaseTrackingShipmentItem.create({ data: { shipment_id: shipment.id, po_id: po.poId, po_item_id: po.poItemId, quantity } });
}

/** The rows of both fixtures above, for the `cleanup` of a suite; call it before the PO item delete. */
export async function cleanupItemShipments(supplierId: number): Promise<void> {
    await prisma.purchaseTrackingShipmentItem.deleteMany({ where: { po: { supplier_id: supplierId } } });
    await prisma.purchaseTrackingShipment.deleteMany({ where: { po: { supplier_id: supplierId } } });
}
