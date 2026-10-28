import { useEffect, useMemo } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useBulkApproveSelection } from "@/features/purchase/po/candidates/use.candidates";
import type { BulkApproveColumnState } from "@/features/purchase/po/candidates/components/bulk-approve";
import { recommendationBulkCandidate } from "./recommendation-state";

/**
 * Bulk Work Order approve of the Recommendation table (AC24, AC25). `viewKey` changes with the filters, period, and
 * group: a selection made in the old view must not carry over to other rows.
 */
export function useRecommendationBulkApprove(rows: readonly ResponseForecastRmDTO[] | undefined, viewKey: string) {
    const approve = useBulkApproveSelection();
    const { selection, failures, toggle, selectAll, deselect, clear } = approve;
    useEffect(() => { clear(); }, [viewKey, clear]);
    const viewCandidates = useMemo(() => (rows ?? []).flatMap((row) => recommendationBulkCandidate(row) ?? []), [rows]);
    const columnState = useMemo<BulkApproveColumnState>(
        () => ({ selection, failures, viewCandidates, onToggle: toggle, onSelectAll: selectAll, onDeselect: deselect }),
        [selection, failures, viewCandidates, toggle, selectAll, deselect],
    );
    return { selection, isPending: approve.isPending, approve: approve.approve, clear, columnState };
}
