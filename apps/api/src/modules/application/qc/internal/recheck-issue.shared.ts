import type { Prisma } from "@prisma/client";
import { recheckIssues, type LotCheck } from "@erp/shared/qc/incoming/decision-calculation";
import { stateInvalid, toQty, type LockedItemLot, type QCClient } from "./qc.shared.js";

// The issues of a "Cek ulang" of Cek Kualitas that stay in REJECT (docs/modules/qc/full-inspection/README.md BR19, A10). The rule is
// `recheckIssues` of @erp/shared; this file reads its input and keeps the waiting units in the lot.

const checkSelect = {
    result: true, good_qty: true, reject_qty: true, defect_qty: true, sample_decision_id: true, recommendation: true, deviation_reason: true,
    corrections: { select: { id: true } },
    defects: { orderBy: { position: "asc" }, select: { source: true, defect_qty: true, special_test: { select: { position: true } } } },
    special_tests: { orderBy: { position: "asc" }, select: { position: true, destructive: true } },
} satisfies Prisma.QCDecisionSelect;
type CheckRow = Prisma.QCDecisionGetPayload<{ select: typeof checkSelect }>;

/** One stored check, also a corrected one and a "Cek ulang", as the calculation reads it. */
export const toLotCheck = (row: CheckRow): LotCheck => ({
    result: row.result,
    reversed: row.corrections.length > 0,
    deviation_reason: row.deviation_reason,
    good_qty: toQty(row.good_qty),
    reject_qty: toQty(row.reject_qty),
    sample_defect_qty: row.defect_qty === null ? null : toQty(row.defect_qty),
    uses_earlier_sample: row.sample_decision_id !== null,
    recommendation: row.recommendation,
    defects: row.defects.map((defect) => ({ source: defect.source, defect_qty: toQty(defect.defect_qty), special_test_position: defect.special_test?.position ?? null })),
    special_tests: row.special_tests.map(({ position, destructive }) => ({ position, destructive })),
});

/** The waiting issue of a lot from all its checks, from the oldest to the newest. */
export const waitingIssueOf = (checks: readonly CheckRow[]): number => recheckIssues(checks.map(toLotCheck)).waiting_issue_qty;

/**
 * The waiting issue of each lot; a lot without one has no entry. One statement finds the lots with a "Cek ulang" that can count, and only
 * those lots get the read of all their checks (D09). A write calls this after it locked the lots (D14).
 */
export async function readWaitingIssues(client: QCClient, lotIds: readonly string[]): Promise<Map<string, number>> {
    if (lotIds.length === 0) return new Map();
    const marked = await client.qCDecision.findMany({
        where: { lot_id: { in: [...lotIds] }, result: "RECHECK", deviation_reason: { not: null }, corrections: { none: {} } }, distinct: ["lot_id"], select: { lot_id: true },
    });
    if (marked.length === 0) return new Map();
    const rows = await client.qCDecision.findMany({
        where: { lot_id: { in: marked.map((row) => row.lot_id) } }, orderBy: [{ created_at: "asc" }, { id: "asc" }], select: { lot_id: true, ...checkSelect },
    });
    const checks = new Map<string, CheckRow[]>(marked.map((row) => [row.lot_id, []]));
    for (const row of rows) checks.get(row.lot_id)!.push(row);
    return new Map([...checks].map(([lotId, own]) => [lotId, waitingIssueOf(own)] as const).filter(([, waiting]) => waiting > 0));
}

const QUANTITY = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

/**
 * A10, AC44, AC46: a write that lowers the undecided quantity must leave more than the waiting issue. `left` is the undecided quantity
 * after the write. The caller holds the locks of the lots and has written nothing yet. 400 QC_STATE_INVALID.
 */
export async function assertWaitingIssuesRemain(tx: QCClient, changes: ReadonlyArray<{ lot: Pick<LockedItemLot, "id" | "lot_code">; left: Prisma.Decimal }>): Promise<void> {
    const waiting = await readWaitingIssues(tx, changes.map(({ lot }) => lot.id));
    for (const { lot, left } of changes) {
        const issueQty = waiting.get(lot.id);
        if (issueQty === undefined || left.gt(issueQty)) continue;
        const quantity = QUANTITY.format(issueQty);
        throw stateInvalid(`Lot ${lot.lot_code} punya ${quantity} issue Cek ulang, jadi sisanya harus lebih dari ${quantity}. Koreksi Cek ulang dulu`);
    }
}

/** AC44: the correction of a quality check makes `waitingQty` wait again, so the lot must still have more than it. */
export function assertCorrectionLeavesIssues(waitingQty: number, left: Prisma.Decimal): void {
    if (waitingQty === 0 || left.gt(waitingQty)) return;
    throw stateInvalid(`Sisa lot harus lebih dari ${QUANTITY.format(waitingQty)} untuk issue Cek ulang. Periksa Goods Issue dan Cek Kuantitas lot ini`);
}
