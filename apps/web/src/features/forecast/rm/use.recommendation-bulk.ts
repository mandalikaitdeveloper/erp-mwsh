import { useMemo } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useBulkApproveSelection } from "@/features/purchase/po/candidates/use.candidates";
import type { BulkApproveColumnState } from "@/features/purchase/po/candidates/candidates.bulk";
import { recommendationBulkCandidate } from "./recommendation-state";

/**
 * Bulk Work Order approve of the Recommendation table (AC24, AC25). `viewKey` changes with the filters, period, and
 * group: a selection made in the old view must not carry over to other rows.
 */
export function useRecommendationBulkApprove(rows: readonly ResponseForecastRmDTO[] | undefined, viewKey: string) {
    const viewCandidates = useMemo(() => (rows ?? []).flatMap((row) => recommendationBulkCandidate(row) ?? []), [rows]);
    // `rows` is undefined while loading: reconcile only against a loaded list.
    const approve = useBulkApproveSelection(viewKey, rows === undefined ? undefined : viewCandidates);
    const { selection, failures, isPending, toggle, selectAll, deselect, clear } = approve;
    const columnState = useMemo<BulkApproveColumnState>(
        () => ({ selection, failures, viewCandidates, isPending, onToggle: toggle, onSelectAll: selectAll, onDeselect: deselect }),
        [selection, failures, viewCandidates, isPending, toggle, selectAll, deselect],
    );
    return { selection, isPending, approve: approve.approve, clear, columnState };
}
