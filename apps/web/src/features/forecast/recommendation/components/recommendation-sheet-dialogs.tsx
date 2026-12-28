import { useEffect, useMemo, useRef, useState } from "react";
import { recommendationUnitKey, type RecommendationUnitsFilterDTO, type ResponseRecommendationUnitsRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { RecommendationUnitsSheetQuery } from "../recommendation.queries";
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

/**
 * The months of the units that the dialog holds (F1-R1-F3). "Periksa Data" and the refresh of a save follow these units, not the
 * filter that the Sheet shows now: the ticked units stay selected when the filter moves. "Setujui Semua" has its own reads and
 * returns no month.
 */
export function sheetDialogMonths(dialog: SheetDialog | null): ApproveMonth[] {
    if (dialog === null || dialog.kind === "approve-all") return [];
    const refs = dialog.kind === "approve-selection"
        ? [...dialog.ready.map((row) => row.unit), ...dialog.empty.map((row) => row.unit), ...dialog.notReady.flatMap((row) => row.month ?? [])]
        : dialog.units.map((row) => row.unit);
    return refs.map(({ month, year }) => ({ month, year }));
}

/**
 * Keeps one Sheet read alive while a dialog, a held request, or a failed refresh needs it (FE-R2-F4, R4-F3). A read of a month that left the
 * filter can leave the cache after its cache time; "Periksa Data" and the refresh of a save then read the month again.
 */
export interface RecommendationUnitReadKeeperProps {
    query: RecommendationUnitsSheetQuery;
}

export function RecommendationUnitReadKeeper({ query }: RecommendationUnitReadKeeperProps) {
    useRecommendationUnits(query);
    return null;
}

interface AllPages {
    rows: ResponseRecommendationUnitsRowDTO[];
    /** Pages are still coming: the batch must not be built from a part of the list, or from a cached list that is being read again. */
    loading: boolean;
    isError: boolean;
    refetch: () => Promise<void>;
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
    return { rows, loading: !isError && (result.isPending || isFetching || hasNextPage), isError, refetch: () => result.refetch().then(() => undefined) };
}

/** Setujui Semua yang Siap: the ready units and the empty units come from the server list of the chosen months (AC43, AC43c). */
function ApproveAllDialog({ base, sheetMonths }: { base: RecommendationDialogBase; sheetMonths: ApproveMonth[] }) {
    const [months, setMonths] = useState<ApproveMonth[]>(sheetMonths);
    const ready = useAllPages(months, "READY");
    const empty = useAllPages(months, "EMPTY");
    const readyRows = useMemo(() => sheetApproveRows(ready.rows).ready, [ready.rows]);
    const readEmptyRows = useMemo(() => sheetApproveRows(empty.rows).empty, [empty.rows]);

    // The two lists are two reads at two moments. A unit that PPIC filled and submitted between them is in both lists, and the shared
    // schema refuses a batch with one unit twice. Both lists are read again; the batch comes only from a consistent pair (F1-R1-F2, BR8).
    const conflict = useMemo(() => {
        const readyKeys = new Set(readyRows.map((row) => recommendationUnitKey(row.unit)));
        return readEmptyRows.map((row) => recommendationUnitKey(row.unit)).filter((key) => readyKeys.has(key)).sort().join(",");
    }, [readyRows, readEmptyRows]);
    const settled = !ready.loading && !empty.loading && !ready.isError && !empty.isError;
    // A re-read belongs to its month scope and to its attempt. The verdict `rereadFinished` names the scope and the conflict that it
    // judged, and an answer of an older attempt never sets it: the user can change the months while a re-read still runs (FE-R2-F2).
    const rereadScope = `${months.map((month) => `${month.year}-${month.month}`).sort().join(",")}#${conflict}`;
    const rereadStarted = useRef("");
    const rereadAttempt = useRef(0);
    const [rereadFinished, setRereadFinished] = useState("");
    // One re-read per conflict. A conflict that the re-read does not clear holds the error with "Coba Lagi" and no empty unit.
    const conflictStuck = conflict !== "" && settled && rereadFinished === rereadScope;
    useEffect(() => {
        if (conflict === "") {
            rereadStarted.current = "";
            rereadAttempt.current += 1;
            setRereadFinished((previous) => (previous === "" ? previous : ""));
            return;
        }
        if (!settled || rereadStarted.current === rereadScope) return;
        rereadStarted.current = rereadScope;
        rereadAttempt.current += 1;
        const attempt = rereadAttempt.current;
        void Promise.all([ready.refetch(), empty.refetch()]).then(() => {
            if (rereadAttempt.current === attempt) setRereadFinished(rereadScope);
        });
        // `ready` and `empty` change on every read; the conflict, the scope, and the settled flag alone decide when the re-read starts.
    }, [conflict, settled, rereadScope]);
    const emptyRows = useMemo(() => (conflictStuck ? [] : readEmptyRows), [conflictStuck, readEmptyRows]);
    const retryRead = () => {
        rereadStarted.current = "";
        rereadAttempt.current += 1;
        setRereadFinished("");
        void ready.refetch();
        void empty.refetch();
    };

    const readFailed = ready.isError || empty.isError || conflictStuck;
    // The dialog that was shown once stays until the user closes it, also after the slot let go of a replay: Hasil and the causes of
    // the skipped units must show. A failed re-read appears inside it and holds a new send (R2-R2-F1, S1-R3-F1). Only the first
    // read can replace it by the error dialog.
    const [shown, setShown] = useState(false);
    // The last scope whose preview ran stays here, so a remount of the dialog never skips "Perbarui Pratinjau" (S2-R3-F2).
    const [previewedKeys, setPreviewedKeys] = useState(() => sheetMonths.map((month) => `${month.year}-${month.month}`).sort().join(","));
    if (readFailed && !shown && base.slot.attempt === null) {
        return (
            <Dialog open onOpenChange={(open) => { if (!open) base.onClose(); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Daftar unit tidak dapat dimuat</DialogTitle>
                        <DialogDescription>Unit yang siap disetujui belum terbaca dari server.</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={base.onClose}>Tutup</Button>
                        <Button type="button" onClick={retryRead}>Coba Lagi</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    }
    if (!shown) setShown(true);
    return (
        <RecommendationApproveDialog
            {...base}
            initialPreviewedKeys={previewedKeys}
            onPreviewedKeysChange={setPreviewedKeys}
            scope="all-ready"
            ready={readyRows}
            empty={emptyRows}
            monthOptions={sheetMonths}
            initialMonths={months}
            keepOpenOnItemRows
            readFailed={readFailed ? { onRetry: retryRead } : undefined}
            onMonthsChange={(next) => setMonths(next.slice().sort(byMonth))}
            loading={ready.loading || empty.loading || (conflict !== "" && !conflictStuck)}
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
