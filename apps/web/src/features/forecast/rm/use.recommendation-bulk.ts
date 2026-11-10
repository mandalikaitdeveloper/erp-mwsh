import { useRef, useState } from "react";
import { useSetAtom } from "jotai";
import { PurchaseOrderCategory } from "@erp/shared";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { useActionBulkApproveWorkOrders } from "@/features/purchase/po/candidates/use.candidates";
import { poPermission } from "@/features/purchase/po/po-permissions";
import {
    BULK_APPROVE_MAX_ROWS,
    bulkApproveToast,
    reconcileBulkSelection,
    summarizeBulkApprove,
    toBulkRequest,
    type BulkApproveCandidate,
    type BulkApproveSummary,
} from "@/features/purchase/po/candidates/candidates.bulk";
import { ApiClientError } from "@/lib/api";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import { recommendationBulkCandidate, workOrderReviewState } from "./recommendation-state";

export type RecommendationApprovalRow = BulkApproveCandidate & {
    name: string;
    code: string | null;
    quantity: number | null;
};

const unavailableReasons = {
    none: "Belum ada Work Order",
    pending: "Data Work Order belum lengkap",
    correction: "Work Order masih dalam koreksi",
    approved: "Work Order sudah disetujui",
};

const approvePermissions = PurchaseOrderCategory.map((category) => poPermission(category, "candidate-approve"));

export function useRecommendationBulkApprove(rows: readonly ResponseForecastRmDTO[], { viewKey, period, selectedCount }: {
    viewKey: string;
    period: { month: number; year: number };
    selectedCount: number;
}) {
    const { has, hasAny } = usePermissions();
    const mutation = useActionBulkApproveWorkOrders();
    const notify = useSetAtom(setNotificationAtom);
    const setError = useSetAtom(errorAtom);
    const pending = useRef(false);
    const [outcome, setOutcome] = useState<{ viewKey: string; summary: BulkApproveSummary }>();
    const summary = outcome?.viewKey === viewKey ? outcome.summary : undefined;

    const eligible: RecommendationApprovalRow[] = [];
    const skipped: { key: string; name: string; reason: string }[] = [];
    for (const row of rows) {
        const candidate = recommendationBulkCandidate(row);
        const approved = candidate && summary?.approvedIds.includes(candidate.workOrderId);
        const locked = row.planning?.monthly.some((month) => month.month === period.month && month.year === period.year && month.locked);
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

    const category = eligible[0]?.category;
    const canConfirm = Boolean(category)
        && eligible.length === selectedCount
        && eligible.length <= BULK_APPROVE_MAX_ROWS
        && eligible.every((row) => row.category === category);

    const isCurrent = (confirmedRows: readonly RecommendationApprovalRow[]) => {
        if (!canConfirm || confirmedRows.length !== selectedCount) return false;
        const selection = new Map(confirmedRows.map((row) => [row.key, row]));
        return reconcileBulkSelection(selection, eligible).selection === selection;
    };

    const approve = async (confirmedRows: readonly RecommendationApprovalRow[]) => {
        if (pending.current || !category || !isCurrent(confirmedRows)) return false;
        const selection = new Map(confirmedRows.map((row) => [row.key, row]));

        pending.current = true;
        try {
            const response = await mutation.mutateAsync({ scope: category, body: toBulkRequest(selection) });
            setOutcome({ viewKey, summary: summarizeBulkApprove(response) });
            notify({ title: "Approve Work Order", message: bulkApproveToast(response) });
            return true;
        } catch (error) {
            setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyetujui Work Order" });
            return false;
        } finally {
            pending.current = false;
        }
    };

    return {
        eligible, skipped, selectedCount, offPage: selectedCount - rows.length, canConfirm,
        canApprove: hasAny(approvePermissions), failures: summary?.failureById, approve, isCurrent, isPending: mutation.isPending,
    };
}
