import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { useBulkApproveReviewAction } from "@/features/purchase/po/candidates/use.candidates";
import { poPermission } from "@/features/purchase/po/po-permissions";
import type { BulkApproveReviewRow, BulkApproveSkippedRow } from "@/features/purchase/po/candidates/candidates.bulk";
import { recommendationBulkCandidate, workOrderReviewState } from "./recommendation-state";

const unavailableReasons = {
    none: "Belum ada Work Order",
    pending: "Data Work Order belum lengkap",
    correction: "Work Order masih dalam koreksi",
    approved: "Work Order sudah disetujui",
};

/**
 * Bulk WO approval from the shared selection of the Recommendation table (AC24, AC25). `rows` are the selected rows of
 * the current page; `viewKey` changes with the filters, period, and group, so a result of an old view is dropped.
 */
export function useRecommendationBulkApprove(rows: readonly ResponseForecastRmDTO[], viewKey: string, period: { month: number; year: number }) {
    const { has } = usePermissions();
    const action = useBulkApproveReviewAction(viewKey);
    const summary = action.summary;

    const eligible: BulkApproveReviewRow[] = [];
    const skipped: BulkApproveSkippedRow[] = [];
    for (const row of rows) {
        const candidate = recommendationBulkCandidate(row);
        const approved = candidate !== null && summary?.approvedIds.includes(candidate.workOrderId) === true;
        const locked = row.planning?.monthly.some((month) => month.month === period.month && month.year === period.year && month.locked) === true;
        if (candidate && !approved && !locked && has(poPermission(candidate.category, "candidate-approve"))) {
            eligible.push({ ...candidate, name: row.rm_name, code: row.rm_code, quantity: row.work_order_quantity });
            continue;
        }
        const reason = approved ? unavailableReasons.approved
            : candidate && locked ? "Periode WO sudah difinalisasi"
            : candidate ? "Anda tidak memiliki izin approve kategori ini"
            : unavailableReasons[workOrderReviewState(row)];
        skipped.push({ key: row.rm_slug, name: row.rm_name, reason });
    }

    /** Sends the confirmed WO of one category; resolves true when the dialog may close. */
    const approve = async (scope: PurchaseOrderCategoryDTO, confirmed: readonly BulkApproveReviewRow[]): Promise<boolean> =>
        (await action.approve(scope, confirmed, eligible)) !== null;

    return { eligible, skipped, failures: summary?.failureById, approve, isPending: action.isPending };
}
