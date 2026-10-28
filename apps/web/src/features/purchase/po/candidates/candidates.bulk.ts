import type { ResponsePurchaseRmCandidateBulkApproveDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

/** API limit of one bulk approve call (AC24). The UI never splits a selection into batches. */
export const BULK_APPROVE_MAX_ROWS = 100;

export type BulkApproveSummary = {
    approvedIds: number[];
    failedIds: number[];
    /** Failed work order id → UI message, shown inline on the row that keeps its checkbox. */
    failureById: Map<number, string>;
};

export function summarizeBulkApprove(response: ResponsePurchaseRmCandidateBulkApproveDTO): BulkApproveSummary {
    const summary: BulkApproveSummary = { approvedIds: [], failedIds: [], failureById: new Map() };
    for (const row of response.results) {
        if (row.status === "APPROVED") summary.approvedIds.push(row.work_order_id);
        else {
            summary.failedIds.push(row.work_order_id);
            summary.failureById.set(row.work_order_id, row.message);
        }
    }
    return summary;
}

export const bulkApproveToast = (response: ResponsePurchaseRmCandidateBulkApproveDTO): string =>
    `${response.approved_count} disetujui, ${response.failed_count} gagal`;
