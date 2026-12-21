import prisma from "../../../config/prisma.js";
import { poItemFixture } from "../../purchase/po/po-item.fixture.js";
import { seedItemOrderedPo, seedItemReceipt, type ItemQcPo } from "../../purchase/po/po-item-qc.fixture.js";

// T6a: real QC rows for the adapter and helper tests of `src/test/qc/internal/`: a PO line with its item, a receipt row, one Incoming,
// its Incoming item, and one lot, inserted directly (no QC service: those are red until T6b to T6d, plan N1). The Incoming and lot use
// the BR15 names (`delivery_note_*`). Test code only.
const ACTOR = "qc-lot-fixture@test.local";
const PO_PREFIX = "PIQC-";

export type RealQcLot = {
    po: ItemQcPo;
    item_id: string;
    incoming_id: string;
    incoming_item_id: string;
    lot_id: string;
    lot_slug: string;
    receipt_item_id: string;
    qc_warehouse_id: string;
    destination_warehouse_id: string;
};

/** One lot of `qty` (the line unit) on a fresh item PO. `ratio` is the frozen line factor: item-unit quantity of 1 line unit. */
export const seedRealQcLot = async (input: { qty: number; ratio?: number } = { qty: 100 }): Promise<RealQcLot> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const po = await seedItemOrderedPo([input.qty]);
    if (input.ratio !== undefined) {
        await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { item_unit_ratio_n: input.ratio, item_unit_ratio_d: 1 } });
    }
    const receipt = await seedItemReceipt(po, { qty: input.qty });
    const itemId = po.item_ids[0]!;
    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `qrl-in-${tag}`, incoming_number: `QCI-QRL-${tag}`.slice(0, 30), po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
            destination_warehouse_id: po.warehouse_id, coverage_rule: "COUNT", delivery_note_number: `SJ-${tag}`, delivery_note_date: new Date(),
            status: "QUANTITY_CHECK", received_on: new Date(), receipt_id: receipt.receipt_id, created_by: ACTOR, created_by_id: "qc-lot-fixture",
        },
    });
    const incomingItem = await prisma.qCIncomingItem.create({
        data: {
            slug: `qrl-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, item_id: itemId, item_type: "RM",
            delivery_note_qty: input.qty, received_qty: input.qty,
        },
    });
    const lot = await prisma.qCLot.create({
        data: {
            slug: `qrl-lot-${tag}`, lot_code: `LOT-QRL-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id, po_item_id: po.po_item_ids[0]!,
            item_id: itemId, item_type: "RM", qc_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id,
            receipt_item_id: receipt.receipt_item_id, received_qty: input.qty, accepted_qty: input.qty, hold_qty: input.qty, counted_at: new Date(), stock_place: "QC_WAREHOUSE",
        },
    });
    return {
        po, item_id: itemId, incoming_id: incoming.id, incoming_item_id: incomingItem.id, lot_id: lot.id, lot_slug: lot.slug,
        receipt_item_id: receipt.receipt_item_id, qc_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id,
    };
};

/** Removes every row of `seedRealQcLot`, the item stock first. The QC Warehouse is shared and stays. */
export const cleanupRealQcLots = async (): Promise<void> => {
    const mine = { po: { supplier: { code: { startsWith: `${PO_PREFIX}S-` } } } };
    const items = { item: { sku: { startsWith: PO_PREFIX } } };
    await prisma.itemStockMovement.deleteMany({ where: items });
    await prisma.itemStockBalance.deleteMany({ where: items });
    await prisma.qCLot.deleteMany({ where: { incoming: mine } });
    await prisma.qCIncomingItem.deleteMany({ where: { incoming: mine } });
    await prisma.qCIncoming.deleteMany({ where: mine });
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseReceipt.deleteMany({ where: mine });
    await poItemFixture(PO_PREFIX).cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PO_PREFIX.toLowerCase() } } });
};
