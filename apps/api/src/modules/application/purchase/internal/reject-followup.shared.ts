import { Prisma } from "@prisma/client";
import { carriedRechecks, rejectDefects, sumDefects } from "@erp/shared/qc/incoming/decision-calculation";
import type { ResponsePurchaseRejectFollowupDTO } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import type { ResponseQCDecisionDefectDTO } from "@erp/shared/qc/incoming/decision-defect.schema";
import { ConflictError } from "../../../../lib/errors.js";
import type { RequestUser } from "../../../../types/index.js";
import { loadPurchaseOrderCoverageStatus } from "../../../../lib/purchase-coverage/coverage.js";
import { decisionDefectSelect, toDecisionDefects } from "../../../../lib/qc-decision-defect.js";
import { assertPurchaseOrderPermission, type PurchaseOrderSupplierCategory } from "./purchase-order.shared.js";

// Internal primitive of the Purchase module for the REJECT follow-up (receipt flow N4, A02). The QC decision creates
// the follow-up and the QC decision correction voids it through these functions, inside the caller's transaction.
// The caller holds the PO row lock first (plan N2, flow.md Locking D14).

const PENDING_HASH = "PENDING";

export type NewRejectFollowup = {
    po_id: string;
    po_item_id: string;
    qc_lot_id: string;
    qc_decision_id: string;
    reject_qty: Prisma.Decimal;
};

/**
 * Creates one PENDING follow-up per REJECT decision (BR6). The stored key and hash are placeholders: the outcome
 * command replaces them with the request key and hash of its own request (unique per PO, S11).
 */
export async function createRejectFollowups(tx: Prisma.TransactionClient, rows: readonly NewRejectFollowup[]): Promise<void> {
    if (rows.length === 0) return;
    await tx.purchaseRejectFollowup.createMany({
        data: rows.map((row) => ({
            slug: `prf-${crypto.randomUUID()}`,
            po_id: row.po_id,
            po_item_id: row.po_item_id,
            qc_lot_id: row.qc_lot_id,
            qc_decision_id: row.qc_decision_id,
            reject_qty: row.reject_qty,
            idempotency_key: crypto.randomUUID(),
            request_hash: PENDING_HASH,
        })),
    });
}

/** Recomputes the PO status from coverage and bumps the PO version. The caller holds the PO lock. */
export async function refreshPurchaseOrderCoverage(
    tx: Prisma.TransactionClient,
    po: { id: string; version: number },
    actorEmail: string,
): Promise<{ status: Awaited<ReturnType<typeof loadPurchaseOrderCoverageStatus>>; version: number }> {
    const status = await loadPurchaseOrderCoverageStatus(tx, po.id);
    const updated = await tx.purchaseOrder.updateMany({
        where: { id: po.id, version: po.version },
        data: { status, version: { increment: 1 }, updated_by: actorEmail },
    });
    if (updated.count !== 1) throw new ConflictError("Versi Purchase Order sudah berubah; muat ulang data", "STALE_PURCHASE_ORDER_VERSION");
    return { status, version: po.version + 1 };
}

/**
 * One check of a lot with its lines and what the rules read: its own Jumlah cacat (null: it reuses a sample) and its tests (special-test
 * BR13), and the reason and the corrections of a "Cek ulang" (full-inspection BR19).
 */
const followupCheck = {
    id: true, result: true, created_at: true, sample_decision_id: true, deviation_reason: true, defect_qty: true,
    defects: { orderBy: { position: "asc" }, select: decisionDefectSelect },
    special_tests: { select: { position: true, destructive: true } },
    corrections: { select: { created_at: true } },
} satisfies Prisma.QCDecisionSelect;
type FollowupCheck = Prisma.QCDecisionGetPayload<{ select: typeof followupCheck }>;

/** Every check of the lot, also a corrected one: a VOIDED follow-up keeps the lines that it had. One statement for all lots (D09). */
const followupChecks = { orderBy: [{ created_at: "asc" }, { id: "asc" }], select: followupCheck } satisfies Prisma.QCLot$decisionsArgs;
type FollowupSource = { qc_decision_id: string; reject_qty: Prisma.Decimal; lot: { decisions: FollowupCheck[] } };

/**
 * The lines of one decision that make up REJECT (special-test BR13, AB11): the shared rule of the REJECT count. A line of a destructive
 * test never reaches Purchasing, nor does its photo. `rejectDefects` filters, so it returns the same line objects.
 */
function rejectLinesOf(decision: FollowupCheck): ResponseQCDecisionDefectDTO[] {
    const lines = toDecisionDefects(decision.defects);
    const counted = new Set(rejectDefects({ sample_defect_qty: decision.defect_qty?.toNumber() ?? null, defects: lines, special_tests: decision.special_tests }));
    return lines.filter((line) => counted.has(line));
}

/**
 * The baris cacat that a REJECT covers, as they were at its decision (lot-inspection BR47, BR48). Only the checks before it that were not
 * corrected at that moment count, back to the decision before (final-decision BR13). First stand the issues of each "Cek ulang"
 * (full-inspection BR19). Then the cacat sampel, in two cases: a HOLD makes no follow-up of its own, and lines below the REJECT mean that
 * the cacat sampel cover the rest. Last stand the own lines of the decision. A final decision has none: its cacat sortir stand on the
 * checks that reuse its sample. Each check gives only its lines of special-test BR13. The lines get one series of positions.
 */
function defectsOf({ qc_decision_id, reject_qty, lot }: FollowupSource): ResponseQCDecisionDefectDTO[] {
    const decision = lot.decisions.find((check) => check.id === qc_decision_id)!;
    const sample = lot.decisions.find((check) => check.id === decision.sample_decision_id);
    const before = lot.decisions.filter((check) =>
        check.created_at < decision.created_at && !check.corrections.some((correction) => correction.created_at < decision.created_at));
    const cut = before.map((check) => check.result).lastIndexOf("DECIDED");
    // Older rows can share a millisecond, and then the id gives no real order. A check that reuses the sample of that DECIDED is newer than it.
    const checks = before.filter((check, index) => index > cut || (check.sample_decision_id !== null && check.sample_decision_id === before[cut]?.id));
    const counted = new Set(carriedRechecks(before));
    const rechecked = checks.filter((check) => counted.has(check)).flatMap(rejectLinesOf);
    const own = rejectLinesOf(decision);
    const reused = checks.filter((check) => check.result !== "RECHECK" && sample !== undefined && check.sample_decision_id === sample.id);
    const sorted = own.length > 0 ? own : reused.flatMap(rejectLinesOf);
    const isSampleShown = sample?.result === "HOLD" || new Prisma.Decimal(sumDefects([...rechecked, ...sorted])).lt(reject_qty);
    return [...rechecked, ...(isSampleShown && sample ? rejectLinesOf(sample) : []), ...sorted].map((defect, index) => ({ ...defect, position: index + 1 }));
}

/** The photo link accepts only a photo of a line that a follow-up of the PO shows (lot-inspection AB12). */
export async function isFollowupPhoto(db: Prisma.TransactionClient, poId: string, photoSlug: string): Promise<boolean> {
    const rows = await db.purchaseRejectFollowup.findMany({
        where: { po_id: poId }, select: { qc_decision_id: true, reject_qty: true, lot: { select: { decisions: followupChecks } } },
    });
    return rows.some((row) => defectsOf(row).some((defect) => defect.photos.some((photo) => photo.slug === photoSlug)));
}

/** The PO detail rows (api.md). viewer_can_follow_up is a display flag; the command stays the authority (BR16). */
export async function loadRejectFollowups(
    db: Prisma.TransactionClient,
    po: { id: string; supplier: PurchaseOrderSupplierCategory },
    actor: RequestUser,
): Promise<ResponsePurchaseRejectFollowupDTO[]> {
    const rows = await db.purchaseRejectFollowup.findMany({
        where: { po_id: po.id },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            po_item: { select: { slug: true } },
            lot: { select: { lot_code: true, incoming: { select: { incoming_number: true } }, decisions: followupChecks } },
            decision: { select: { reason: true, created_by_id: true } },
            voided_by_correction: { select: { reason: true } },
        },
    });
    let holdsOrderKey = true;
    try {
        assertPurchaseOrderPermission(actor, po.supplier, "order");
    } catch {
        holdsOrderKey = false;
    }
    return rows.map((row) => {
        const defects = defectsOf(row);
        return {
            slug: row.slug,
            po_item_slug: row.po_item.slug,
            lot_code: row.lot.lot_code,
            qc_incoming_code: row.lot.incoming.incoming_number,
            reject_qty: row.reject_qty.toNumber(),
            // A new decision has its reasons on the baris cacat; an older one keeps its text (lot-inspection BR48).
            qc_reason: row.decision.reason ?? (defects.map((defect) => defect.reason).join("; ") || null),
            defects,
            status: row.status,
            outcome: row.outcome,
            reason: row.reason,
            decided_by: row.decided_by,
            decided_at: row.decided_at,
            voided_by: row.voided_by,
            voided_at: row.voided_at,
            voided_reason: row.voided_by_correction?.reason ?? null,
            viewer_can_follow_up: row.status === "PENDING" && holdsOrderKey && row.decision.created_by_id !== actor.id,
        };
    });
}

export type VoidRejectFollowupInput = {
    qc_decision_id: string;
    correction_id: string;
    receipt_item_id: string;
    po: { id: string; version: number };
    actor_email: string;
    occurred_on: Date;
};

/**
 * Voids the follow-up of a corrected QC decision. A DONE REPLACE follow-up also gets one reversing quantity
 * correction, which raises the coverage back by the rejected quantity; the PO status and version follow. A
 * follow-up is never deleted (D11). Returns true when the coverage moved.
 */
export async function voidRejectFollowupForDecision(tx: Prisma.TransactionClient, input: VoidRejectFollowupInput): Promise<boolean> {
    const followup = await tx.purchaseRejectFollowup.findUnique({ where: { qc_decision_id: input.qc_decision_id } });
    if (!followup || followup.status === "VOIDED") return false;
    let coverageMoved = false;
    if (followup.status === "DONE" && followup.outcome === "REPLACE") {
        const original = await tx.purchaseReceiptQuantityCorrection.findFirstOrThrow({
            where: { reject_followup_id: followup.id, source_kind: "REJECT_REPLACE" },
            select: { id: true },
        });
        await tx.purchaseReceiptQuantityCorrection.create({
            data: {
                slug: `prqc-${crypto.randomUUID()}`,
                po_id: followup.po_id,
                po_item_id: followup.po_item_id,
                receipt_item_id: input.receipt_item_id,
                incoming_correction_id: input.correction_id,
                reversal_of_id: original.id,
                source_kind: "REJECT_REPLACE_REVERSAL",
                reject_followup_id: followup.id,
                delta_qty: followup.reject_qty,
                occurred_on: input.occurred_on,
                created_by: input.actor_email,
            },
        });
        coverageMoved = true;
    }
    await tx.purchaseRejectFollowup.update({
        where: { id: followup.id },
        data: { status: "VOIDED", voided_by: input.actor_email, voided_at: new Date(), voided_by_correction_id: input.correction_id },
    });
    if (coverageMoved) await refreshPurchaseOrderCoverage(tx, input.po, input.actor_email);
    return coverageMoved;
}
