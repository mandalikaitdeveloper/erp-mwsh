import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { legacyRmStock } from "../fixtures/legacy-rows.js";
import { ensureQcWarehouse, QC_WAREHOUSE_SLUG } from "../fixtures/qc-warehouse.js";

// final-decision BR24: a receive needs one active Packing List file and one active Surat Jalan file. A legacy fixture incoming
// has none, so each suite that receives it calls this helper after the create. It inserts the rows only; no S3 call happens.
// The attachment rows are not stored files: the fake file_key is never read back by these suites.
export const attachReceiveDocuments = async (incomingSlug: string, kinds: readonly ("PACKING_LIST" | "DELIVERY_NOTE")[] = ["PACKING_LIST", "DELIVERY_NOTE"]): Promise<void> => {
    const incoming = await prisma.qCIncoming.findUniqueOrThrow({ where: { slug: incomingSlug }, select: { id: true } });
    await prisma.qCAttachment.createMany({
        data: kinds.map((document_type) => {
            const tag = crypto.randomUUID().slice(0, 8);
            return {
                slug: `qcat-fx-${tag}`,
                owner_type: "INCOMING" as const,
                incoming_id: incoming.id,
                document_type,
                title: `${document_type} fixture ${tag}`,
                file_key: `qc-fixture/${tag}.pdf`,
                original_name: "fixture.pdf",
                mime_type: "application/pdf",
                size_bytes: 1024,
                uploaded_by: "qc-fixture@test.local",
                idempotency_key: crypto.randomUUID(),
                request_hash: createHash("sha256").update(`fixture-${tag}`).digest("hex"),
            };
        }),
    });
};

// Shared QC test support. QC tables hold rows of the QC suites only, and the suites run
// serially on one test slot, so the cleanup removes every QC row in FK order before the
// Purchase fixtures delete their receipts, POs, and warehouses.
// One transaction: the deferred trigger qc_arrival_sj_document checks at commit, when the arrivals are gone. Deleting
// the attachments in a statement of their own would refuse the delete of the last document file of an arrival.
export const cleanupQcRows = async (): Promise<void> => {
    await prisma.$transaction(async (tx) => {
        // The sampling guards refuse a row delete, and a plan row restricts its decision (plan N2, data.md → Data rules).
        // The count lines do the same with their count, and the baris cacat with their decision (lot-inspection data.md → I10).
        // A batch change restricts its lot, and its guard refuses a row delete (final-decision I14, plan N9). A revision of the BA
        // texts does the same with its decision or count (form-templates I6). A special test is
        // frozen and restricts its decision and its version (special-test S13). PostgreSQL truncates a referenced table only
        // with every table that references it in the same command, so the Goods Issue chain joins: qc_issues and
        // qc_decision_defects reference the special tests; the items, corrections, attachments, and audit events reference
        // qc_issues; returns, settlements, and the dormant S4-2c releases reference the items (pg_constraint, special-test plan N6,
        // as src/test/setup.ts).
        // An order of a full inspection is frozen and restricts its count or decision (full-inspection I2).
        // A row delete of a special-test item would also queue the deferred balance check of its lot.
        // TRUNCATE fires no row trigger and rolls back with this transaction. It runs first: attachments and audit events
        // restrict their handovers, and every truncated row goes before the decision and lot deletes.
        await tx.$executeRaw`
            TRUNCATE TABLE "qc_attachments", "qc_audit_events",
              "qc_issue_corrections", "qc_returns", "qc_loan_settlements", "qc_issue_releases", "qc_issue_items", "qc_issues",
              "qc_decision_special_tests",
              "qc_sampling_cells", "qc_sampling_ranges", "qc_decision_sampling_plans",
              "qc_sampling_standard_events", "qc_sampling_standards",
              "qc_count_box_findings", "qc_count_box_lines", "qc_lot_box_lines",
              "qc_decision_defect_photos", "qc_decision_defects", "qc_lot_batch_changes", "qc_hold_actions", "qc_full_inspections"`;
        await tx.qCApproval.deleteMany();
        // T8: a handover item restricts its handover and its lot (the order of `resetDatabase()`).
        await tx.qCHandoverItem.deleteMany();
        await tx.qCHandover.deleteMany();
        await tx.purchaseReceiptQuantityCorrection.deleteMany({ where: { reversal_of_id: { not: null } } });
        await tx.purchaseReceiptQuantityCorrection.deleteMany();
        // Reject follow-ups restrict their decision, lot, and voiding correction (L144).
        await tx.purchaseRejectFollowup.deleteMany();
        await tx.qCIncomingCorrection.deleteMany();
        // A later decision restricts the decision with its cacat sampel.
        await tx.qCDecision.deleteMany({ where: { sample_decision_id: { not: null } } });
        await tx.qCDecision.deleteMany();
        // A count difference restricts its count (L290), and a receive difference its receipt. The notifications of payments stay.
        await tx.notification.deleteMany({ where: { OR: [{ count_id: { not: null } }, { receipt_id: { not: null } }] } });
        await tx.qCCount.deleteMany();
        await tx.qCLot.deleteMany();
        await tx.qCIncomingItem.deleteMany();
        await tx.qCIncoming.deleteMany();
    }, { timeout: 60_000 });
};

/** The check that owns the Berita Acara texts: a quality HOLD (`decision`) or a quantity HOLD (`count`). */
export type HoldKind = "decision" | "count";
export type SeededHold = { kind: HoldKind; id: string; slug: string; ba_number: string };

const HOLD_ACTOR = "qc-hold-fixture@test.local";

/**
 * Writes one saved HOLD of a lot as its row, with its BA number (form-templates BR1). No stock moves and the lot row stays:
 * only the reads of the check and its texts consume it. `created_at` orders several checks of one lot (L293).
 */
export const seedHold = async (kind: HoldKind, target: { incoming_id: string; lot_id: string }, created_at = new Date()): Promise<SeededHold> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const row = {
        ...target, id: crypto.randomUUID(), slug: `qc-hold-${kind}-${tag}`, ba_number: `BA-FX-${tag}`, created_at,
        occurred_on: created_at, created_by: HOLD_ACTOR, created_by_id: "qc-hold-fixture",
    };
    if (kind === "decision") {
        await prisma.qCDecision.create({ data: { ...row, result: "HOLD", good_qty: 0, reject_qty: 0, held_qty: 10, deviation_reason: "Menunggu supplier" } });
    } else {
        await prisma.qCCount.create({
            data: { ...row, outcome: "HOLD", matches_delivery_note: false, expected_qty: 10, previous_qty: 10, actual_qty: 8, delta_qty: 0, reason: "Kurang 2" },
        });
    }
    return { kind, id: row.id, slug: row.slug, ba_number: row.ba_number };
};

/** One revision of the texts of a HOLD. An absent text is null. `changed_at` has no default in the database. */
export type HoldRevision = Pick<Prisma.QCHoldActionCreateManyInput, "revision" | "root_cause" | "corrective_action" | "preventive_action" | "conclusion">
    & { changed_at: Date; id?: string; changed_by?: string };

/** Adds revisions to one HOLD, in the given order. The rows refuse a delete: run `cleanupQcRows` after it. */
export const seedHoldRevisions = async (hold: Pick<SeededHold, "kind" | "id">, revisions: readonly HoldRevision[]): Promise<void> => {
    await prisma.qCHoldAction.createMany({
        data: revisions.map((revision) => ({
            changed_by: HOLD_ACTOR, ...revision, slug: `qcha-fx-${crypto.randomUUID()}`, changed_by_id: "qc-hold-fixture",
            ...(hold.kind === "decision" ? { decision_id: hold.id } : { count_id: hold.id }),
        })),
    });
};

/**
 * One HOLD of each check on the lot, each with its full inspection order (full-inspection I2). An order is frozen and restricts its
 * check, so only cleanupQcRows and resetDatabase remove these rows (plan 2026-12-22 T10, L290).
 */
export const seedFullInspectionOrders = async (target: { incoming_id: string; lot_id: string }): Promise<void> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const actor = { created_by: "qc-full-inspection-fixture@test.local", created_by_id: "qc-full-inspection-fixture" };
    const row = { incoming_id: target.incoming_id, lot_id: target.lot_id, occurred_on: new Date(), ...actor };
    await prisma.qCCount.create({
        data: {
            ...row, slug: `qcc-fi-${tag}`, matches_delivery_note: true, expected_qty: 90, previous_qty: 90, actual_qty: 90, delta_qty: 0,
            outcome: "HOLD", ba_number: `KTS-FI-${tag}`, full_inspection: { create: { slug: `qcfi-c-${tag}`, at_check: true, ...actor } },
        },
    });
    await prisma.qCDecision.create({
        data: {
            ...row, slug: `qcd-fi-${tag}`, good_qty: 0, reject_qty: 0, result: "HOLD", defect_qty: 9, recommendation: "HOLD", held_qty: 90,
            ba_number: `KUA-FI-${tag}`, full_inspection: { create: { slug: `qcfi-d-${tag}`, at_check: false, reason: "Uji bakar gagal", ...actor } },
        },
    });
};

/** The rows of seedFullInspectionOrders, counted over every table that a test reset must empty. */
export const fullInspectionRows = async () => ({
    count_orders: await prisma.qCFullInspection.count({ where: { count_id: { not: null } } }),
    decision_orders: await prisma.qCFullInspection.count({ where: { decision_id: { not: null } } }),
    held_counts: await prisma.qCCount.count({ where: { outcome: "HOLD" } }),
    held_decisions: await prisma.qCDecision.count({ where: { result: "HOLD" } }),
    lots: await prisma.qCLot.count(),
});

/** The plan snapshot of a special test: the columns of a stored visual plan (special-test data.md → Models). */
export type SpecialTestPlan = Pick<
    Prisma.QCDecisionSpecialTestUncheckedCreateInput,
    "standard_id" | "level" | "lot_min" | "lot_max" | "lot_qty" | "cell_sample_size" | "cell_ac" | "sample_size" | "ac"
>;

export type SeededSpecialTests = { test_ids: [string, string]; posted_issue_id: string; reversed_issue_id: string };

const SPECIAL_TEST_ACTOR = "qc-special-test-fixture@test.local";

/**
 * Two destructive special tests of one decision (special-test BR11), each with its Goods Issue of one HOLD item of
 * `sample_size` units of the lot: the first Goods Issue stays POSTED, the second is REVERSED (plan 2026-12-21 T10, N6).
 * The rows commit as the decision and the reversal do, so every deferred trigger checks them at the commit: the tests,
 * the Goods Issues, the items, and the lot balance in one transaction; the reversal and the lowered balance in a second.
 * A special test refuses a row delete (S13): only cleanupQcRows and resetDatabase remove these rows.
 */
export const seedDestructiveSpecialTests = async (
    target: { decision_id: string; lot_id: string; qc_warehouse_id: string },
    plan: SpecialTestPlan,
): Promise<SeededSpecialTests> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const testIds: [string, string] = [crypto.randomUUID(), crypto.randomUUID()];
    const issueIds: [string, string] = [crypto.randomUUID(), crypto.randomUUID()];
    await prisma.$transaction(async (tx) => {
        await tx.qCDecisionSpecialTest.createMany({
            data: testIds.map((id, index) => ({
                ...plan,
                id,
                decision_id: target.decision_id,
                position: index + 1,
                name: index === 0 ? "Uji bakar" : "Uji tekan",
                destructive: true,
                defect_qty: 0,
                recommendation: "ACCEPT" as const,
                was_default: true,
            })),
        });
        await tx.qCIssue.createMany({
            data: issueIds.map((id, index) => ({
                id,
                slug: `qcg-st-${tag}-${index + 1}`,
                issue_number: `QCG-ST-${tag}-${index + 1}`,
                type: "CONSUMPTION" as const,
                purpose: "SAMPLING" as const,
                qc_warehouse_id: target.qc_warehouse_id,
                occurred_on: new Date(),
                recipient_name: "Lab QC",
                reason: "Uji khusus",
                created_by: SPECIAL_TEST_ACTOR,
                created_by_id: "qc-special-test-fixture",
                decision_id: target.decision_id,
                special_test_id: testIds[index],
            })),
        });
        await tx.qCIssueItem.createMany({
            data: issueIds.map((issue_id, index) => ({
                slug: `qcgi-st-${tag}-${index + 1}`,
                issue_id,
                lot_id: target.lot_id,
                qc_warehouse_id: target.qc_warehouse_id,
                source_condition: "HOLD" as const,
                issued_qty: plan.sample_size,
            })),
        });
        await tx.qCLot.update({ where: { id: target.lot_id }, data: { special_sample_qty: 2 * plan.sample_size } });
    });
    await prisma.$transaction(async (tx) => {
        await tx.qCIssue.update({
            where: { id: issueIds[1] },
            data: { status: "REVERSED", reversed_by: SPECIAL_TEST_ACTOR, reversed_at: new Date(), reverse_reason: "Salah input", version: { increment: 1 } },
        });
        await tx.qCLot.update({ where: { id: target.lot_id }, data: { special_sample_qty: plan.sample_size } });
    });
    return { test_ids: testIds, posted_issue_id: issueIds[0], reversed_issue_id: issueIds[1] };
};

/** The special-test rows of seedDestructiveSpecialTests, counted over every table that a test reset must empty. */
export const specialTestRows = async () => ({
    special_tests: await prisma.qCDecisionSpecialTest.count(),
    posted_issues: await prisma.qCIssue.count({ where: { status: "POSTED", special_test_id: { not: null } } }),
    reversed_issues: await prisma.qCIssue.count({ where: { status: "REVERSED", special_test_id: { not: null } } }),
    issue_items: await prisma.qCIssueItem.count(),
    lots: await prisma.qCLot.count(),
    lots_with_special_samples: await prisma.qCLot.count({ where: { special_sample_qty: { gt: 0 } } }),
    decisions: await prisma.qCDecision.count(),
});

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
            delivery_note_number: `SJ-${tag}`,
            delivery_note_date: receipt.receipt_date,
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
            delivery_note_qty: target.received_qty,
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
            stock_place: "QC_WAREHOUSE",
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
            matches_delivery_note: false,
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

/** Adds one baris isi with one baris temuan to a seeded count. The rows refuse a delete: run `cleanupQcRows` after it. */
export const seedCountBoxes = async (countId: string): Promise<void> => {
    // A count made by the count service already has its own baris isi (positions from 1): the seeded row takes the next free position.
    const last = await prisma.qCCountBoxLine.aggregate({ where: { count_id: countId }, _max: { position: true } });
    await prisma.qCCountBoxLine.create({
        data: { count_id: countId, position: (last._max.position ?? 0) + 1, box_content_qty: 30, box_count: 3, findings: { create: { position: 1, box_count: 1, content_qty: 28 } } },
    });
};

/** Adds the count-difference notification of one account to a seeded count (lot-inspection BR34). Returns its slug. */
export const seedCountNotification = async (input: {
    count_id: string; po_id: string; account_id: string; category?: string; slug?: string; created_at?: Date;
}): Promise<string> => {
    const row = await prisma.notification.create({
        data: {
            slug: input.slug ?? `ntf-qc-${crypto.randomUUID()}`, account_id: input.account_id, type: "QC_COUNT_DIFFERENCE",
            po_id: input.po_id, count_id: input.count_id, category: input.category ?? "LOCAL",
            ...(input.created_at && { created_at: input.created_at }),
        },
        select: { slug: true },
    });
    return row.slug;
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
