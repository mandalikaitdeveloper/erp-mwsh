import { useEffect, useMemo, useState } from "react";
import type { RecommendationUnitsFilterDTO, ResponseRecommendationUnitsRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRecommendationUnits } from "../use.recommendation";
import { RecommendationApproveDialog, type ApproveEmptyRow, type ApproveMonth, type ApproveReadyRow } from "./recommendation-approve-dialog";
import type { ApproveNotReadyRow } from "./recommendation-approve-preview";
import { sheetApproveRows } from "./recommendation-sheet-rows";
import {
    RecommendationConfirmEmptyDialog,
    RecommendationRejectDialog,
    type RecommendationDialogBase,
    type RecommendationDialogUnit,
    type RecommendationRejectDialogUnit,
    type SkippedUnit,
} from "./recommendation-signed-dialogs";

/** The dialog that a bulk button of the Sheet opened. The rows are those of the moment of the click (L461). */
export type SheetDialog =
    | { kind: "approve-selection"; ready: ApproveReadyRow[]; empty: ApproveEmptyRow[]; notReady: ApproveNotReadyRow[] }
    | { kind: "approve-all" }
    | { kind: "reject"; units: RecommendationRejectDialogUnit[]; skipped: SkippedUnit[] }
    | { kind: "confirm-empty"; units: RecommendationDialogUnit[]; skipped: SkippedUnit[] };

const byMonth = (a: ApproveMonth, b: ApproveMonth): number => a.year - b.year || a.month - b.month;

interface AllPages {
    rows: ResponseRecommendationUnitsRowDTO[];
    /** Pages are still coming: the batch must not be built from a part of the list, or from a cached list that is being read again. */
    loading: boolean;
    isError: boolean;
    refetch: () => void;
}

/**
 * Reads every server page of one tab (api.md:121-122): "Setujui Semua yang Siap" never works from the loaded Sheet page.
 * The next page starts when the last one ends. A list that is being read again counts as loading, so old rows never fill a batch.
 */
function useAllPages(months: ApproveMonth[], filter: RecommendationUnitsFilterDTO): AllPages {
    const result = useRecommendationUnits({ months, filter });
    const { hasNextPage, isFetching, isError, fetchNextPage } = result;
    // `pages` is a dependency: a fast answer can pass `isFetching` true and false inside one render, and only the new page re-runs the effect.
    const pages = result.data?.pages.length ?? 0;
    useEffect(() => {
        if (hasNextPage && !isFetching && !isError) void fetchNextPage();
    }, [hasNextPage, isFetching, isError, fetchNextPage, pages]);
    const rows = useMemo(() => result.data?.pages.flatMap((page) => page.units) ?? [], [result.data]);
    return { rows, loading: !isError && (result.isPending || isFetching || hasNextPage), isError, refetch: () => void result.refetch() };
}

/** Setujui Semua yang Siap: the ready units and the empty units come from the server list of the chosen months (AC43, AC43c). */
function ApproveAllDialog({ base, sheetMonths }: { base: RecommendationDialogBase; sheetMonths: ApproveMonth[] }) {
    const [months, setMonths] = useState<ApproveMonth[]>(sheetMonths);
    const ready = useAllPages(months, "READY");
    const empty = useAllPages(months, "EMPTY");
    const readyRows = useMemo(() => sheetApproveRows(ready.rows).ready, [ready.rows]);
    const emptyRows = useMemo(() => sheetApproveRows(empty.rows).empty, [empty.rows]);

    const readFailed = ready.isError || empty.isError;
    // While the slot holds a request, a failed re-read never replaces the dialog: it would drop "Kirim Ulang" and the close
    // confirmation. The dialog shows the failure itself (R2-R2-F1).
    if (readFailed && base.slot.attempt === null) {
        return (
            <Dialog open onOpenChange={(open) => { if (!open) base.onClose(); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Daftar unit tidak dapat dimuat</DialogTitle>
                        <DialogDescription>Unit yang siap disetujui belum terbaca dari server.</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={base.onClose}>Tutup</Button>
                        <Button type="button" onClick={() => { ready.refetch(); empty.refetch(); }}>Coba Lagi</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    }
    return (
        <RecommendationApproveDialog
            {...base}
            scope="all-ready"
            ready={readyRows}
            empty={emptyRows}
            monthOptions={sheetMonths}
            initialMonths={months}
            keepOpenOnItemRows
            readFailed={readFailed ? { onRetry: () => { ready.refetch(); empty.refetch(); } } : undefined}
            onMonthsChange={(next) => setMonths(next.slice().sort(byMonth))}
            loading={ready.loading || empty.loading}
        />
    );
}

interface RecommendationSheetDialogsProps {
    dialog: SheetDialog | null;
    base: RecommendationDialogBase;
    /** The months of the filter "Bulan" of the Sheet: the months that the dialog of "Setujui Semua yang Siap" offers. */
    sheetMonths: ApproveMonth[];
}

/** The dialogs of the Sheet. They stay mounted with the host, so a closed Sheet never drops a running request (L547). */
export function RecommendationSheetDialogs({ dialog, base, sheetMonths }: RecommendationSheetDialogsProps) {
    if (dialog === null) return null;
    switch (dialog.kind) {
        case "approve-selection":
            return <RecommendationApproveDialog {...base} scope="selection" ready={dialog.ready} empty={dialog.empty} notReady={dialog.notReady} keepOpenOnItemRows />;
        case "approve-all":
            return <ApproveAllDialog base={base} sheetMonths={sheetMonths} />;
        case "reject":
            return <RecommendationRejectDialog {...base} units={dialog.units} skipped={dialog.skipped} />;
        case "confirm-empty":
            return <RecommendationConfirmEmptyDialog {...base} units={dialog.units} skipped={dialog.skipped} />;
    }
}
