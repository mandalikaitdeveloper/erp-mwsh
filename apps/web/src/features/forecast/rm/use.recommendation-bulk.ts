import { useRef, useState } from "react";
import { useSetAtom } from "jotai";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { useActionBulkApproveWorkOrders } from "@/features/purchase/po/candidates/use.candidates";
import { poPermission } from "@/features/purchase/po/po-permissions";
import {
    BULK_APPROVE_MAX_ROWS,
    bulkApproveToast,
    isBulkReviewCurrent,
    summarizeBulkApprove,
    toBulkRequest,
    type BulkApproveReviewRow,
    type BulkApproveSkippedRow,
    type BulkApproveSummary,
} from "@/features/purchase/po/candidates/candidates.bulk";
import { ApiClientError } from "@/lib/api";
import { errorAtom, setNotificationAtom } from "@/shared/store";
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
    const mutation = useActionBulkApproveWorkOrders();
    const notify = useSetAtom(setNotificationAtom);
    const setError = useSetAtom(errorAtom);
    const pending = useRef(false);
    const [outcome, setOutcome] = useState<{ viewKey: string; summary: BulkApproveSummary }>();
    const summary = outcome?.viewKey === viewKey ? outcome.summary : undefined;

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
    const approve = async (scope: PurchaseOrderCategoryDTO, confirmed: readonly BulkApproveReviewRow[]): Promise<boolean> => {
        if (pending.current || confirmed.length === 0 || confirmed.length > BULK_APPROVE_MAX_ROWS) return false;
        if (confirmed.some((row) => row.category !== scope) || !isBulkReviewCurrent(confirmed, eligible)) return false;
        pending.current = true;
        try {
            const response = await mutation.mutateAsync({ scope, body: toBulkRequest(new Map(confirmed.map((row) => [row.key, row]))) });
            setOutcome({ viewKey, summary: summarizeBulkApprove(response) });
            notify({ title: "Persetujuan Work Order", message: bulkApproveToast(response) });
            return true;
        } catch (error) {
            setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyetujui Work Order" });
            return false;
        } finally {
            pending.current = false;
        }
    };

    return { eligible, skipped, failures: summary?.failureById, approve, isPending: mutation.isPending };
}
