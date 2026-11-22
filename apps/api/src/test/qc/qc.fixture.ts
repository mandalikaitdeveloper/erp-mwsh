import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";

// Shared QC test support. QC tables hold rows of the QC suites only, and the suites run
// serially on one test slot, so the cleanup removes every QC row in FK order before the
// Purchase fixtures delete their receipts, POs, and warehouses.
export const cleanupQcRows = async (): Promise<void> => {
    await prisma.qCAttachment.deleteMany();
    await prisma.qCAuditEvent.deleteMany();
    await prisma.qCApproval.deleteMany();
    await prisma.qCHandoverItem.deleteMany();
    await prisma.qCHandover.deleteMany();
    await prisma.qCIssueCorrection.deleteMany();
    await prisma.qCReturn.deleteMany();
    await prisma.qCLoanSettlement.deleteMany();
    await prisma.qCIssueItem.deleteMany();
    await prisma.qCIssue.deleteMany();
    await prisma.purchaseReceiptQuantityCorrection.deleteMany({ where: { reversal_of_id: { not: null } } });
    await prisma.purchaseReceiptQuantityCorrection.deleteMany();
    // A reject follow-up points to its decision, lot, and voiding correction; its quantity corrections are gone above.
    await prisma.purchaseRejectFollowup.deleteMany();
    await prisma.qCIncomingCorrection.deleteMany();
    await prisma.qCDecision.deleteMany();
    await prisma.qCCount.deleteMany();
    await prisma.qCLot.deleteMany();
    await prisma.qCIncomingItem.deleteMany();
    await prisma.qCIncoming.deleteMany();
};

const FIXTURE_ACTOR = "qc-coverage-fixture@test.local";

export type CoverageReceiptTarget = {
    po_id: string;
    po_item_id: string;
    rm_id: string;
    destination_warehouse_id: string;
    receipt_id: string;
    receipt_item_id: string;
    received_qty: number;
};

export type SeededCountCorrection = {
    incoming_id: string;
    lot_id: string;
    count_id: string;
    correction_id: string;
};

/**
 * Writes the minimum QC rows for one count correction of a receipt item: a QC warehouse,
 * an Incoming linked to the receipt, one lot, one count, and the immutable coverage correction.
 * Only the Purchase coverage readers consume these rows; no stock balance is posted.
 */
export const seedCountCorrection = async (
    target: CoverageReceiptTarget,
    actualQty: number,
    tag = crypto.randomUUID().slice(0, 8),
): Promise<SeededCountCorrection> => {
    const delta = new Prisma.Decimal(actualQty).minus(target.received_qty);
    const qcWarehouse = await prisma.warehouse.create({
        data: {
            slug: `qc-cov-wh-${tag}`,
            name: `QC Coverage ${tag}`,
            type: ["RAW_MATERIAL"],
            stock_role: "QC_INCOMING",
            updated_by: FIXTURE_ACTOR,
        },
    });
    const receipt = await prisma.purchaseReceipt.findUniqueOrThrow({ where: { id: target.receipt_id }, select: { receipt_date: true } });
    const incoming = await prisma.qCIncoming.create({
        data: {
            slug: `qc-cov-in-${tag}`,
            incoming_number: `QCI-COV-${tag}`,
            po_id: target.po_id,
            qc_warehouse_id: qcWarehouse.id,
            destination_warehouse_id: target.destination_warehouse_id,
            // The receipt of this fixture is coverage (a receipt posted at the physical receipt): the LEGACY rule (BR12).
            coverage_rule: "LEGACY",
            sj_number: `SJ-${tag}`,
            sj_date: receipt.receipt_date,
            status: "QUALITY_CHECK",
            received_on: receipt.receipt_date,
            receipt_id: target.receipt_id,
            created_by: FIXTURE_ACTOR,
            created_by_id: "qc-coverage-fixture",
        },
    });
    const item = await prisma.qCIncomingItem.create({
        data: {
            slug: `qc-cov-item-${tag}`,
            incoming_id: incoming.id,
            po_id: target.po_id,
            po_item_id: target.po_item_id,
            rm_id: target.rm_id,
            sj_qty: target.received_qty,
            received_qty: target.received_qty,
        },
    });
    const lot = await prisma.qCLot.create({
        data: {
            slug: `qc-cov-lot-${tag}`,
            lot_code: `LOT-COV-${tag}`,
            incoming_id: incoming.id,
            incoming_item_id: item.id,
            po_item_id: target.po_item_id,
            rm_id: target.rm_id,
            qc_warehouse_id: qcWarehouse.id,
            destination_warehouse_id: target.destination_warehouse_id,
            receipt_item_id: target.receipt_item_id,
            received_qty: target.received_qty,
            accepted_qty: actualQty,
            hold_qty: actualQty,
            counted_at: new Date(),
        },
    });
    const count = await prisma.qCCount.create({
        data: {
            slug: `qc-cov-count-${tag}`,
            incoming_id: incoming.id,
            lot_id: lot.id,
            matches_sj: false,
            expected_qty: target.received_qty,
            previous_qty: target.received_qty,
            actual_qty: actualQty,
            delta_qty: delta,
            reason: "Selisih hitung fixture",
            posting_group_id: delta.isZero() ? null : crypto.randomUUID(),
            occurred_on: receipt.receipt_date,
            created_by: FIXTURE_ACTOR,
            created_by_id: "qc-coverage-fixture",
        },
    });
    const correction = await prisma.purchaseReceiptQuantityCorrection.create({
        data: {
            slug: `qc-cov-prqc-${tag}`,
            po_id: target.po_id,
            po_item_id: target.po_item_id,
            receipt_item_id: target.receipt_item_id,
            count_id: count.id,
            delta_qty: delta,
            occurred_on: receipt.receipt_date,
            created_by: FIXTURE_ACTOR,
        },
    });
    return { incoming_id: incoming.id, lot_id: lot.id, count_id: count.id, correction_id: correction.id };
};

/** Reverses one seeded count correction once through a COUNT Incoming correction. */
export const seedCountCorrectionReversal = async (seeded: SeededCountCorrection, tag = crypto.randomUUID().slice(0, 8)): Promise<void> => {
    const original = await prisma.purchaseReceiptQuantityCorrection.findUniqueOrThrow({ where: { id: seeded.correction_id } });
    const incomingCorrection = await prisma.qCIncomingCorrection.create({
        data: {
            slug: `qc-cov-corr-${tag}`,
            incoming_id: seeded.incoming_id,
            kind: "COUNT",
            count_id: seeded.count_id,
            reason: "Pembalik hitung fixture",
            occurred_on: original.occurred_on,
            created_by: FIXTURE_ACTOR,
            created_by_id: "qc-coverage-fixture",
        },
    });
    await prisma.purchaseReceiptQuantityCorrection.create({
        data: {
            slug: `qc-cov-prqc-rev-${tag}`,
            po_id: original.po_id,
            po_item_id: original.po_item_id,
            receipt_item_id: original.receipt_item_id,
            incoming_correction_id: incomingCorrection.id,
            reversal_of_id: original.id,
            delta_qty: original.delta_qty.negated(),
            occurred_on: original.occurred_on,
            created_by: FIXTURE_ACTOR,
        },
    });
};

/** Removes the QC warehouses that seedCountCorrection created. */
export const cleanupQcCoverageWarehouses = async (): Promise<void> => {
    const warehouses = await prisma.warehouse.findMany({ where: { slug: { startsWith: "qc-cov-wh-" } }, select: { id: true } });
    await prisma.rMStock.deleteMany({ where: { location_id: { in: warehouses.map(({ id }) => id) } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "qc-cov-wh-" } } });
};
