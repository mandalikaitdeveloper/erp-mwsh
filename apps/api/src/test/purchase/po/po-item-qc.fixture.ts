import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { nextPurchaseReceiptNumber } from "../../../lib/purchase-coverage/coverage.js";
import { derivePurchaseOrderStatusFromDb } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { cleanupQcRows } from "../../qc/qc.fixture.js";
import { currentTestPeriod } from "../receipt/receipt.fixtures.js";
import { poItemFixture, type PoItemRef } from "./po-item.fixture.js";

// S4-1 T10 (N11): the PO detail and list readers on an ITEM PO line whose receipts, QC Incoming rows, lots, counts,
// decisions, and REJECT follow-ups are inserted directly. The QC writes of an item line are S4-2 (BR22), so no QC
// service is called here; the rows carry `item_id` and `item_type` and no `rm_id` (the S4-1 schema allows it).
// Test code only. No stock movement is posted: only the PO readers consume these rows.
const PREFIX = "PIQC-";
const ACTOR = "po-item-qc-fixture@test.local";
export const ITEM_QC_ACTOR = ACTOR;
const fixture = poItemFixture(PREFIX);

export type ItemQcPo = {
    po_id: string;
    po_slug: string;
    po_number: string;
    po_item_ids: string[];
    po_item_slugs: string[];
    item_ids: string[];
    warehouse_id: string;
    qc_warehouse_id: string;
    version: number;
};

export const cleanupItemQcPos = async (): Promise<void> => {
    await cleanupQcRows();
    const mine = { po: { supplier: { code: { startsWith: `${PREFIX}S-` } } } };
    await prisma.purchaseReceiptItem.deleteMany({ where: { po_item: mine } });
    await prisma.purchaseReceipt.deleteMany({ where: mine });
    // The PO rows restrict their warehouses: the fixture removes the POs and items first.
    await fixture.cleanup();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
    await prisma.purchaseDocumentSequence.deleteMany({ where: { period_key: { startsWith: currentTestPeriod().getUTCFullYear().toString() } } });
};

/** An ORDERED item PO of one supplier: one line per quantity, in the item unit, with a destination and a QC warehouse. */
export const seedItemOrderedPo = async (quantities: number[]): Promise<ItemQcPo> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const supplier = await fixture.createSupplier(tag);
    const warehouse = await prisma.warehouse.create({ data: { slug: `${PREFIX}wh-${tag}`.toLowerCase(), name: `${PREFIX}WH ${tag}`, type: ["RAW_MATERIAL"], updated_by: ACTOR } });
    const qcWarehouse = await prisma.warehouse.create({ data: { slug: `${PREFIX}qc-${tag}`.toLowerCase(), name: `${PREFIX}QC ${tag}`, type: ["RAW_MATERIAL"], stock_role: "QC_INCOMING", updated_by: ACTOR } });
    const refs: PoItemRef[] = [];
    for (const [index] of quantities.entries()) {
        const ref = await fixture.createItem(`${PREFIX}${tag}-${index + 1}`);
        await fixture.linkSupplier(ref.id, supplier.id, 1000);
        refs.push(ref);
    }
    const unit = await prisma.unit.findUniqueOrThrow({ where: { id: refs[0]!.unitId } });
    const total = quantities.reduce((sum, qty) => sum + qty * 1000, 0);
    const po = await prisma.purchaseOrder.create({
        data: {
            slug: `${PREFIX}po-${tag}`.toLowerCase(), po_number: `${PREFIX}${tag.toUpperCase()}`, supplier_id: supplier.id, destination_warehouse_id: warehouse.id,
            source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1, version: 1, po_date: currentTestPeriod(),
            total_amount: total, total_amount_idr: total, supplier_payable_amount: total, supplier_payable_amount_idr: total,
            created_by: ACTOR, updated_by: ACTOR, ordered_by: ACTOR, ordered_at: new Date(),
            items: {
                create: quantities.map((qty, index) => ({
                    slug: `${PREFIX}item-${tag}-${index + 1}`.toLowerCase(), item_id: refs[index]!.id, item_type: "RM" as const, unit_id: refs[index]!.unitId,
                    item_unit_ratio_n: 1, item_unit_ratio_d: 1, rm_code_snapshot: refs[index]!.sku, rm_name_snapshot: `${PREFIX}${tag} item ${index + 1}`, rm_uom_snapshot: unit.name,
                    ordered_qty: qty, cancelled_qty: 0, manual_qty: qty, unit_price: 1000,
                })),
            },
        },
        include: { items: { orderBy: [{ created_at: "asc" }, { slug: "asc" }] } },
    });
    return {
        po_id: po.id, po_slug: po.slug, po_number: po.po_number!, po_item_ids: po.items.map(({ id }) => id), po_item_slugs: po.items.map(({ slug }) => slug),
        item_ids: refs.map(({ id }) => id), warehouse_id: warehouse.id, qc_warehouse_id: qcWarehouse.id, version: po.version,
    };
};

/** A direct RECEIPT of one line (the coverage of the PO readers): no stock posting; the PO status and version follow it. */
export const seedItemReceipt = async (po: ItemQcPo, line: { item_index?: number; qty: number; missing_qty?: number }) => {
    const receiptDate = new Date();
    const period = new Date(Date.UTC(receiptDate.getUTCFullYear(), receiptDate.getUTCMonth(), 1));
    return prisma.$transaction(async (tx) => {
        const current = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { version: true } });
        const poVersion = current.version + 1;
        const receipt = await tx.purchaseReceipt.create({ data: {
            slug: `receipt-${crypto.randomUUID()}`, receipt_number: await nextPurchaseReceiptNumber(tx, period), po_id: po.po_id, warehouse_id: po.warehouse_id,
            type: "RECEIPT", receipt_date: receiptDate, idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64), po_version: poVersion, created_by: ACTOR,
        } });
        const item = await tx.purchaseReceiptItem.create({ data: {
            slug: `receipt-item-${crypto.randomUUID()}`, receipt_id: receipt.id, po_id: po.po_id, po_item_id: po.po_item_ids[line.item_index ?? 0]!,
            type: "RECEIPT", qty: line.qty, missing_qty: line.missing_qty ?? 0, created_by: ACTOR,
        } });
        await tx.purchaseOrder.update({ where: { id: po.po_id }, data: { status: await derivePurchaseOrderStatusFromDb(tx, po.po_id), version: poVersion, updated_by: ACTOR } });
        return { receipt_id: receipt.id, receipt_slug: receipt.slug, receipt_item_id: item.id, po_version: poVersion, received_qty: line.qty, po_item_id: item.po_item_id };
    });
};
export type ItemReceipt = Awaited<ReturnType<typeof seedItemReceipt>>;

const incomingOf = async (po: ItemQcPo, receipt: ItemReceipt | null, tag: string, status: "AWAITING_RECEIPT" | "QUALITY_CHECK" | "CANCELLED") =>
    prisma.qCIncoming.create({ data: {
        slug: `piqc-in-${tag}`, incoming_number: `QCI-PIQC-${tag}`.slice(0, 30), po_id: po.po_id, qc_warehouse_id: po.qc_warehouse_id,
        destination_warehouse_id: receipt ? po.warehouse_id : null, coverage_rule: receipt ? "LEGACY" : "COUNT", sj_number: `SJ-${tag}`, sj_date: new Date(), status,
        received_on: receipt ? new Date() : null, receipt_id: receipt?.receipt_id ?? null, created_by: ACTOR, created_by_id: "po-item-qc-fixture",
    } });

/** An AWAITING_RECEIPT Incoming that allocates `qty` of line 0: the active incoming quantity of the coverage (BR13). */
export const seedItemAwaitingIncoming = async (po: ItemQcPo, qty: number) => {
    const tag = crypto.randomUUID().slice(0, 8);
    const incoming = await incomingOf(po, null, tag, "AWAITING_RECEIPT");
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: po.po_item_ids[0]! }, select: { item_id: true, item_type: true } });
    await prisma.qCIncomingItem.create({ data: {
        slug: `piqc-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: po.po_item_ids[0]!, item_id: line.item_id, item_type: line.item_type,
        sj_qty: qty, allocated_qty: qty,
    } });
    return incoming;
};

/** One COUNT Incoming of the receipt with its lot, count, and the immutable coverage correction (item twin of `seedCountCorrection`). */
export const seedItemCountCorrection = async (po: ItemQcPo, receipt: ItemReceipt, actualQty: number, tag = crypto.randomUUID().slice(0, 8)) => {
    const delta = new Prisma.Decimal(actualQty).minus(receipt.received_qty);
    const incoming = await incomingOf(po, receipt, tag, "QUALITY_CHECK");
    const line = await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: receipt.po_item_id }, select: { item_id: true, item_type: true } });
    const incomingItem = await prisma.qCIncomingItem.create({ data: {
        slug: `piqc-in-item-${tag}`, incoming_id: incoming.id, po_id: po.po_id, po_item_id: receipt.po_item_id, item_id: line.item_id, item_type: line.item_type,
        sj_qty: receipt.received_qty, received_qty: receipt.received_qty,
    } });
    const lot = await prisma.qCLot.create({ data: {
        slug: `piqc-lot-${tag}`, lot_code: `LOT-PIQC-${tag}`, incoming_id: incoming.id, incoming_item_id: incomingItem.id, po_item_id: receipt.po_item_id,
        item_id: line.item_id, item_type: line.item_type, qc_warehouse_id: po.qc_warehouse_id, destination_warehouse_id: po.warehouse_id,
        receipt_item_id: receipt.receipt_item_id, received_qty: receipt.received_qty, accepted_qty: actualQty, hold_qty: actualQty, counted_at: new Date(),
    } });
    const count = await prisma.qCCount.create({ data: {
        slug: `piqc-count-${tag}`, incoming_id: incoming.id, lot_id: lot.id, matches_sj: false, expected_qty: receipt.received_qty, previous_qty: receipt.received_qty,
        actual_qty: actualQty, delta_qty: delta, reason: "Selisih hitung fixture", posting_group_id: delta.isZero() ? null : crypto.randomUUID(),
        occurred_on: new Date(), created_by: ACTOR, created_by_id: "po-item-qc-fixture",
    } });
    const correction = await prisma.purchaseReceiptQuantityCorrection.create({ data: {
        slug: `piqc-prqc-${tag}`, po_id: po.po_id, po_item_id: receipt.po_item_id, receipt_item_id: receipt.receipt_item_id, count_id: count.id,
        delta_qty: delta, occurred_on: new Date(), created_by: ACTOR,
    } });
    return { incoming_id: incoming.id, lot_id: lot.id, count_id: count.id, correction_id: correction.id };
};

/**
 * The REJECT scenario of the follow-up tests on an item line: 1000 ordered, 600 received, 580 counted (correction -20),
 * decided 550 GOOD and 30 REJECT by `decider`. The decision creates one PENDING follow-up (BR6). Direct rows: the QC
 * receive, count, and decision services of an item line are S4-2.
 */
export const seedItemRejectScenario = async (decider: { id: string; email: string }) => {
    const po = await seedItemOrderedPo([1000]);
    const receipt = await seedItemReceipt(po, { qty: 600 });
    const seeded = await seedItemCountCorrection(po, receipt, 580);
    const lot = await prisma.qCLot.update({ where: { id: seeded.lot_id }, data: { good_qty: 550, hold_qty: 0, reject_qty: 30 }, select: { id: true } });
    await prisma.qCIncoming.update({ where: { id: seeded.incoming_id }, data: { status: "INSPECTION_COMPLETED" } });
    const decision = await prisma.qCDecision.create({ data: {
        slug: `piqc-decision-${lot.id.slice(0, 8)}`, incoming_id: seeded.incoming_id, lot_id: lot.id, good_qty: 550, reject_qty: 30, reason: "Kemasan rusak",
        posting_group_id: crypto.randomUUID(), occurred_on: new Date(), created_by: decider.email, created_by_id: decider.id,
    } });
    const followup = await prisma.purchaseRejectFollowup.create({ data: {
        slug: `piqc-followup-${lot.id.slice(0, 8)}`, po_id: po.po_id, po_item_id: receipt.po_item_id, qc_lot_id: lot.id, qc_decision_id: decision.id, reject_qty: 30,
        idempotency_key: crypto.randomUUID(), request_hash: "0".repeat(64),
    } });
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { id: seeded.incoming_id }, select: { slug: true } });
    return { po, incomingSlug: incoming.slug, followupSlug: followup.slug, decisionId: decision.id, incomingId: seeded.incoming_id };
};
export type ItemRejectScenario = Awaited<ReturnType<typeof seedItemRejectScenario>>;
