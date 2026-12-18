import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { legacyRmStock } from "../fixtures/legacy-rows.js";
import { ensureQcWarehouse, QC_WAREHOUSE_SLUG } from "../fixtures/qc-warehouse.js";

// BR3 (arrival-document): a receive needs one active Surat Jalan file. A legacy fixture incoming has none, so each
// suite that receives it calls this helper after the create. It inserts the row only; no S3 call happens.
// The attachment row is not a stored file: the fake file_key is never read back by these suites.
export const attachSjFile = async (incomingSlug: string, tag = crypto.randomUUID().slice(0, 8)): Promise<void> => {
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incomingSlug }, select: { id: true } });
    await prisma.qCAttachment.create({
        data: {
            slug: `qcat-sj-${tag}`,
            owner_type: "INCOMING",
            incoming_id: incoming.id,
            document_type: "SURAT_JALAN",
            title: `Surat Jalan fixture ${tag}`,
            file_key: `qc-fixture/sj-${tag}.pdf`,
            original_name: "sj-fixture.pdf",
            mime_type: "application/pdf",
            size_bytes: 1024,
            uploaded_by: "qc-fixture@test.local",
            idempotency_key: crypto.randomUUID(),
            request_hash: createHash("sha256").update(`sj-fixture-${tag}`).digest("hex"),
        },
    });
};

// Shared QC test support. QC tables hold rows of the QC suites only, and the suites run
// serially on one test slot, so the cleanup removes every QC row in FK order before the
// Purchase fixtures delete their receipts, POs, and warehouses.
// One transaction: the deferred trigger qc_arrival_sj_document checks at commit, when the arrivals are gone. Deleting
// the attachments in a statement of their own would refuse the delete of the last Surat Jalan file of an arrival.
export const cleanupQcRows = async (): Promise<void> => {
    await prisma.$transaction(async (tx) => {
        await tx.qCAttachment.deleteMany();
        await tx.qCAuditEvent.deleteMany();
        await tx.qCApproval.deleteMany();
        await tx.qCHandoverItem.deleteMany();
        await tx.qCHandover.deleteMany();
        await tx.qCIssueCorrection.deleteMany();
        await tx.qCReturn.deleteMany();
        await tx.qCLoanSettlement.deleteMany();
        // S4-2c T8: a release row restricts its issue line (the order of `resetDatabase()`, T29).
        await tx.qCIssueRelease.deleteMany();
        await tx.qCIssueItem.deleteMany();
        await tx.qCIssue.deleteMany();
        await tx.purchaseReceiptQuantityCorrection.deleteMany({ where: { reversal_of_id: { not: null } } });
        await tx.purchaseReceiptQuantityCorrection.deleteMany();
        // Reject follow-ups restrict their decision, lot, and voiding correction (L144).
        await tx.purchaseRejectFollowup.deleteMany();
        await tx.qCIncomingCorrection.deleteMany();
        // The sampling guards refuse a row delete, and a plan row restricts its decision (plan N2, data.md → Data rules).
        // TRUNCATE fires no row trigger and rolls back with this transaction, so it runs before the decision delete.
        await tx.$executeRaw`
            TRUNCATE TABLE "qc_sampling_cells", "qc_sampling_ranges", "qc_decision_sampling_plans",
              "qc_sampling_standard_events", "qc_sampling_standards"`;
        await tx.qCDecision.deleteMany();
        await tx.qCCount.deleteMany();
        // S4-2b T16: a `Penyerahan` line restricts its lot, and the delete guards refuse a row delete of a posted document; TRUNCATE fires
        // no row trigger (the order of `resetDatabase()`, T42).
        await tx.$executeRaw`TRUNCATE TABLE "qc_penyerahan_lines", "qc_penyerahan"`;
        await tx.qCLot.deleteMany();
        await tx.qCIncomingItem.deleteMany();
        await tx.qCIncoming.deleteMany();
    }, { timeout: 60_000 });
};

// S4-2b T11: `seedCountCorrection` below writes OLD rows (`rm_id`, no `item_id`): it serves the old receipt endpoints and the
// coverage readers of old rows (BR3, plan N5). An item twin (`seedItemUncountedLot` of `incoming.coverage.fixture.ts`, the item
// receipt of `po-item-qc.fixture.ts`) serves the item suites; the callers outside this task move with T15 and T19.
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
    // The one QC Warehouse (BR35, warehouses_one_qc_incoming_key): every fixture incoming shares it.
    const qcWarehouse = await ensureQcWarehouse();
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

/** Removes the one QC warehouse that ensureQcWarehouse created for seedCountCorrection. Call it after cleanupQcRows. */
export const cleanupQcCoverageWarehouses = async (): Promise<void> => {
    const warehouses = await prisma.warehouse.findMany({ where: { slug: QC_WAREHOUSE_SLUG }, select: { id: true } });
    await legacyRmStock.deleteMany({ where: { location_id: { in: warehouses.map(({ id }) => id) } } });
    await prisma.warehouse.deleteMany({ where: { slug: QC_WAREHOUSE_SLUG } });
};
