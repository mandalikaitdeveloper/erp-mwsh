import { ClipboardCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { recommendationUnitKey, type RecommendationUnitRefDTO, type RecommendationUnitsFilterDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAtomValue } from "jotai";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { isActAsAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { refetchQueryTargetsFresh } from "@/lib/query-refresh";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { recommendationKeys, type RecommendationUnitsSheetQuery } from "../recommendation.queries";
import { recommendationCommandUnits, useRecommendationCommandSlot, useRecommendationUnits } from "../use.recommendation";
import type { ApproveMonth } from "./recommendation-approve-dialog";
import { MonthFilter, monthKey, readMonthKeys, unitsKeyText } from "./recommendation-sheet-month-filter";
import { RecommendationSheetDialogs, RecommendationUnitReadKeeper, sheetDialogMonths, type SheetDialog } from "./recommendation-sheet-dialogs";
import {
    isConfirmableEmpty,
    isWaitingApproval,
    SHEET_TABS,
    sheetApproveRows,
    sheetBulkStates,
    sheetMonthOptions,
    sheetRowCause,
    type SheetCounts,
    type SheetRow,
} from "./recommendation-sheet-rows";
import { BulkButton, RecommendationSelectionFooter } from "./recommendation-sheet-actions";
import { RecommendationSheetTable } from "./recommendation-sheet-table";
import { UNCERTAIN_TITLE } from "./recommendation-result";

type BulkId = "approve" | "reject" | "confirmEmpty" | "approveAll";

const EMPTY_MESSAGES: Record<RecommendationUnitsFilterDTO, string> = {
    ALL: "Belum ada rekomendasi",
    READY: "Belum ada rekomendasi yang siap",
    EMPTY: "Tidak ada rekomendasi kosong",
    NOT_READY: "Tidak ada rekomendasi yang perlu dilengkapi",
    DONE: "Belum ada rekomendasi yang selesai",
};

const ATTEMPT_TITLES = { sending: "Permintaan sedang dikirim", uncertain: UNCERTAIN_TITLE, failed: "Permintaan ditolak server" } as const;

/**
 * The side panel "Persetujuan Bulan" (ui.md → Persetujuan Bulan): a worklist of the units of the chosen months with the
 * server tabs, the append list, and the four bulk buttons. The host stays mounted, so it owns the attempt slot of the
 * dialogs that it opens (L547). The button that opens it shows only for `forecast:rm:approve`.
 */
const kindOrder = (kind: string): number => (kind === "DISCONTINUE" ? 0 : kind === "PRODEV" ? 1 : 2);

/** The order of the server: year, month, kind, key. The Sheet sorts a whole selection by it, whatever list the rows came from. */
const serverOrder = (a: SheetRow, b: SheetRow): number =>
    a.unit.year - b.unit.year || a.unit.month - b.unit.month || kindOrder(a.unit.kind) - kindOrder(b.unit.kind) || a.unit.key.localeCompare(b.unit.key);

/** A ticked row with the list read that it came from: a later read of the same list can prove that the unit is gone (R3-R1-F5). */
interface SelectedRow {
    row: SheetRow;
    readKey: string;
    readAt: number;
}

export function RecommendationMonthSheet({ readMonth, renderTrigger }: { readMonth: ApproveMonth; renderTrigger?: (button: React.ReactElement | null, fallback: React.Ref<HTMLButtonElement>) => React.ReactNode }) {
    const { has } = usePermissions();
    const actAs = useAtomValue(isActAsAtom);
    const queryClient = useQueryClient();
    const slot = useRecommendationCommandSlot();
    const options = useMemo(() => sheetMonthOptions(readMonth), [readMonth]);
    const [open, setOpen] = useState(false);
    const [months, setMonths] = useState<ApproveMonth[]>([readMonth]);
    const [filter, setFilter] = useState<RecommendationUnitsFilterDTO>("ALL");
    const [selected, setSelected] = useState<ReadonlyMap<string, SelectedRow>>(new Map());
    const [pointed, setPointed] = useState<BulkId | null>(null);
    const [dialog, setDialog] = useState<SheetDialog | null>(null);
    const lastDialog = useRef<SheetDialog | null>(null);
    // The recovery of a failed refresh stays inside the dialog of its save (DS-M07): one flag for the save of this dialog, gone when the dialog
    // closes. A list query of the Sheet shows its own error state with "Coba Lagi" (a read of that query only).
    const [savedStale, setSavedStale] = useState(false);
    const lastSave = useRef<readonly RecommendationUnitRefDTO[] | null>(null);

    const query = { months, filter };
    const units = useRecommendationUnits(open ? query : null);
    const rows = useMemo(() => units.data?.pages.flatMap((page) => page.units) ?? [], [units.data]);
    const loadedCounts = units.data?.pages[0]?.counts;

    // The counts of the last answer stay while the next tab loads, so the tabs and "Setujui Semua" never blink. They belong
    // to their months: a new month shows no count until its own answer, and a failed read leaves none (R3-R1-F4).
    const monthsKey = months.map(monthKey).join(",");
    const [kept, setKept] = useState<{ monthsKey: string; counts: SheetCounts } | null>(null);
    useEffect(() => { if (loadedCounts) setKept({ monthsKey, counts: loadedCounts }); }, [loadedCounts, monthsKey]);
    const counts = loadedCounts ?? (kept?.monthsKey === monthsKey ? kept.counts : null);

    // A selected row shows the values of the newest read of its unit. A row that the same list, read again, no longer holds
    // is gone: it leaves the actions (R3-R1-F5). The rows go to the actions in the order of the table (R3-R1-F6, R2-R1-F8).
    const readKey = JSON.stringify([monthsKey, filter]);
    // The proof is kept for each unit: a unit that a settled and complete read of its own list no longer holds is gone for good,
    // also after a change of tab. While more pages wait, an absent unit may only have moved to the next page: it is
    // unverified and holds the actions until it loads (R3-R2-F2).
    // The verdict stays for each unit, across tabs: the newest row of the unit judges each action, and a unit with a verdict and no
    // row in the list on screen stays out until a read shows it again (S2-R3-F1).
    const [verdicts, setVerdicts] = useState<ReadonlyMap<string, "gone" | "unverified">>(new Map());
    const { selectedRows, goneCount, unverifiedCount, verdictChanges, rowUpdates } = useMemo(() => {
        const byKey = new Map(rows.map((row) => [recommendationUnitKey(row.unit), row] as const));
        const settled = open && units.data !== undefined && !units.isFetching;
        const taken: SheetRow[] = [];
        const changes: Array<[string, "gone" | "unverified" | null]> = [];
        const updates: Array<[string, SelectedRow]> = [];
        let gone = 0;
        let unverified = 0;
        for (const [key, entry] of selected) {
            const fresh = byKey.get(key);
            const verdict = verdicts.get(key);
            // A row of a list that was read before the stored one is older: it never judges the unit (R4-F1).
            if (fresh !== undefined && units.dataUpdatedAt >= entry.readAt) {
                // The newest row judges the unit again and replaces the stored row with its read time, so no tab falls back to an old row.
                if (verdict !== undefined) changes.push([key, null]);
                if (fresh !== entry.row) updates.push([key, { row: fresh, readKey, readAt: units.dataUpdatedAt }]);
                taken.push(fresh);
                continue;
            }
            const sameList = settled && entry.readKey === readKey && units.dataUpdatedAt >= entry.readAt;
            // A complete list that lacks the unit proves it gone; with more pages the unit may only have moved: unverified.
            const next = verdict === "gone" ? "gone"
                : sameList ? (units.hasNextPage ? "unverified" : "gone")
                : verdict;
            if (next === undefined) {
                taken.push(entry.row);
                continue;
            }
            if (next !== verdict) changes.push([key, next]);
            if (next === "gone") gone += 1;
            else unverified += 1;
        }
        // The order of the server for the whole selection, also for a unit out of view: year, month, kind, key (R2-R2-F5, R3-R2-F3).
        return { selectedRows: taken.sort(serverOrder), goneCount: gone, unverifiedCount: unverified, verdictChanges: changes, rowUpdates: updates };
    }, [selected, rows, verdicts, open, units.data, units.isFetching, units.dataUpdatedAt, units.hasNextPage, readKey]);
    if (rowUpdates.length > 0) {
        setSelected((previous) => {
            const next = new Map(previous);
            for (const [key, entry] of rowUpdates) if (next.has(key)) next.set(key, entry);
            return next;
        });
    }
    // Keeps the verdicts in state while rendering, never through an effect (FT05): the next render has nothing new to add.
    if (verdictChanges.length > 0) {
        setVerdicts((previous) => {
            const next = new Map(previous);
            for (const [key, verdict] of verdictChanges) {
                if (verdict === null) next.delete(key);
                else next.set(key, verdict);
            }
            return next;
        });
    }
    const bulk = sheetBulkStates({ selected: selectedRows, counts, actAs, responsive: !!renderTrigger });
    const selectedKeys = useMemo(() => new Set(selected.keys()), [selected]);

    const openDialog = (next: SheetDialog) => {
        lastDialog.current = next;
        // A dialog never inherits the save of an older one: its late refresh result must find no save to match (R6-F1).
        lastSave.current = null;
        setSavedStale(false);
        setDialog(next);
    };
    // A selected row that a button leaves out is named with its cause before the run (DS-G05, ui.md:326).
    const skippedOf = (taken: (row: SheetRow) => boolean) => selectedRows.filter((row) => !taken(row)).map((row) => ({ label: row.label, cause: sheetRowCause(row, !!renderTrigger) }));
    const press: Record<BulkId, () => void> = {
        approve: () => openDialog({ kind: "approve-selection", ...sheetApproveRows(selectedRows, !!renderTrigger) }),
        approveAll: () => openDialog({ kind: "approve-all" }),
        reject: () => openDialog({
            kind: "reject",
            units: selectedRows.filter(isWaitingApproval).flatMap((row) => row.maker_sign_off_id === null ? [] : [{
                unit: row.unit, label: row.label, fingerprint: row.fingerprint, lifecycle_id: row.lifecycle_id, work_order_count: row.work_order_count,
                maker_sign_off_id: row.maker_sign_off_id,
            }]),
            skipped: skippedOf(isWaitingApproval),
        }),
        confirmEmpty: () => openDialog({
            kind: "confirm-empty",
            units: selectedRows.filter(isConfirmableEmpty).map((row) => ({ unit: row.unit, label: row.label, fingerprint: row.fingerprint, lifecycle_id: row.lifecycle_id, work_order_count: row.work_order_count })),
            skipped: skippedOf(isConfirmableEmpty),
        }),
    };

    // A unit that the user ticks again is in the list now, so its old proof of absence ends.
    const forgetGone = (keys: readonly string[]) => setVerdicts((previous) => {
        if (!keys.some((key) => previous.has(key))) return previous;
        const next = new Map(previous);
        for (const key of keys) next.delete(key);
        return next;
    });
    const toggleRow = (row: SheetRow, checked: boolean) => {
        if (checked) forgetGone([recommendationUnitKey(row.unit)]);
        setSelected((previous) => {
            const next = new Map(previous);
            if (checked) next.set(recommendationUnitKey(row.unit), { row, readKey, readAt: units.dataUpdatedAt });
            else next.delete(recommendationUnitKey(row.unit));
            return next;
        });
    };
    const toggleAll = (checked: boolean) => {
        if (checked) forgetGone(rows.map((row) => recommendationUnitKey(row.unit)));
        setSelected((previous) => {
            const next = new Map(previous);
            for (const row of rows) {
                if (checked) next.set(recommendationUnitKey(row.unit), { row, readKey, readAt: units.dataUpdatedAt });
                else next.delete(recommendationUnitKey(row.unit));
            }
            return next;
        });
    };
    const changeOpen = (next: boolean) => {
        setOpen(next);
        // The Sheet opens on the month that the screen shows now, also after the period changed while it was closed (R3-R1-F8).
        if (next) setMonths([readMonth]);
        if (!next) {
            setSelected(new Map());
            setVerdicts(new Map());
            setPointed(null);
        }
    };

    const reload = () => void units.refetch();
    // The reads that "Periksa Data" and the refresh of a save target (F1-R1-F3, FE-R2-F4, R3-F2, R4-F1): the list on screen, and one read
    // for each month of the units in the request (not of the dialog before the user left some out) that the list on screen does not hold.
    // A kept read (RecommendationUnitReadKeeper) stays in the cache, so the check never passes on the month on screen alone. A cached
    // read joins them only when it holds such a month and no month outside the request: its failure says nothing about the save.
    const screenMonths = new Set(months.map(monthKey));
    const readQueriesFor = (units: ReadonlyArray<ApproveMonth>): RecommendationUnitsSheetQuery[] => {
        const payloadMonths = new Set(units.map(monthKey));
        // Only a month that the list on screen does not hold needs its own read: the list on screen covers the others.
        const wanted = new Map(units.map(({ month, year }) => [monthKey({ month, year }), { month, year }] as const).filter(([key]) => !screenMonths.has(key)));
        const queries: RecommendationUnitsSheetQuery[] = [query];
        for (const month of wanted.values()) queries.push({ months: [month], filter: "ALL" });
        if (wanted.size === 0) return queries;
        const known = new Set(queries.map(unitsKeyText));
        for (const { queryKey } of queryClient.getQueryCache().findAll({ queryKey: [...recommendationKeys.all, "units"] })) {
            const held = readMonthKeys(queryKey);
            const cached = queryKey[2] as RecommendationUnitsSheetQuery;
            if (held.some((key) => wanted.has(key)) && held.every((key) => payloadMonths.has(key)) && !known.has(unitsKeyText(cached))) {
                known.add(unitsKeyText(cached));
                queries.push(cached);
            }
        }
        return queries;
    };
    const readKeysFor = (units: ReadonlyArray<ApproveMonth>): QueryKey[] => readQueriesFor(units).map((read) => recommendationKeys.units(read));
    // The reads that stay alive while a dialog or a held request may need them: the months of the dialog and the months of the stored
    // payload (also for "Setujui Semua yang Siap", whose units the dialog does not hold) (R4-F3).
    const screenKey = unitsKeyText(query);
    const keptReads = new Map<string, RecommendationUnitsSheetQuery>();
    const keep = (read: RecommendationUnitsSheetQuery) => { if (unitsKeyText(read) !== screenKey) keptReads.set(unitsKeyText(read), read); };
    const heldMonths = slot.attempt ? recommendationCommandUnits(slot.attempt.payload) : [];
    for (const { month, year } of [...sheetDialogMonths(dialog), ...heldMonths]) if (!screenMonths.has(monthKey({ month, year }))) keep({ months: [{ month, year }], filter: "ALL" });
    const base = {
        responsive: !!renderTrigger, slot,
        onClose: () => {
            lastSave.current = null;
            setSavedStale(false);
            setDialog(null);
        },
        onReload: reload,
        refreshQueryKeys: readKeysFor,
        // The save is confirmed: the selection of this moment is processed and leaves at once. A unit that the user ticks while the
        // refresh runs stays (F1-R1-F4).
        onCommitted: (committed: ReadonlyArray<RecommendationUnitRefDTO>) => {
            lastSave.current = committed;
            setSavedStale(false);
            setSelected(new Map());
        },
        // The result of an older save never changes the dialog of a newer one.
        onRefreshResult: (fresh: boolean, committed: ReadonlyArray<RecommendationUnitRefDTO>) => {
            if (lastSave.current === committed) setSavedStale(!fresh);
        },
        savedStale,
        // The reads of the save are read again; only a fresh answer ends the notice of the dialog.
        onRetryRefresh: () => {
            const committed = lastSave.current;
            if (committed === null) return;
            void refetchQueryTargetsFresh(queryClient, readKeysFor(committed)).then((fresh) => {
                if (fresh && lastSave.current === committed) setSavedStale(false);
            });
        },
    };

    const button = useRef<HTMLButtonElement>(null);
    const fallback = useRef<HTMLButtonElement>(null);
    if (!has(PERMISSIONS.forecastRm.approve)) return renderTrigger?.(null, fallback) ?? null;

    const tab = SHEET_TABS.find((candidate) => candidate.filter === filter) ?? SHEET_TABS[0]!;
    const attempt = slot.attempt;
    const listError = units.isError && !units.isFetchNextPageError;
    const reason = pointed === null ? null : bulk[pointed].reason;

    const selectionActions = <>
        <BulkButton label="Konfirmasi Kosong" state={bulk.confirmEmpty} variant="outline" onPress={press.confirmEmpty} onPoint={() => setPointed("confirmEmpty")} />
        <BulkButton label="Tolak" state={bulk.reject} variant="destructive" onPress={press.reject} onPoint={() => setPointed("reject")} />
    </>;
    const trigger = <Button ref={button} type="button" variant="outline" size="sm"
        className={renderTrigger ? "h-11 gap-1.5 px-2 text-xs text-primary lg:h-9" : undefined} onClick={() => changeOpen(true)}>
        {renderTrigger ? <><ClipboardCheck aria-hidden/>Persetujuan</> : "Persetujuan Bulan"}
    </Button>;
    return (
        <>
            {renderTrigger ? renderTrigger(trigger, fallback) : trigger}
            <Sheet open={open} onOpenChange={changeOpen}>
                <SheetContent className={cn("w-full gap-3 sm:max-w-5xl", renderTrigger && "overflow-hidden bg-card [&>button.absolute]:top-1 [&>button.absolute]:right-1 [&>button.absolute]:grid [&>button.absolute]:size-11 [&>button.absolute]:place-items-center")} onCloseAutoFocus={renderTrigger ? event => {
                    event.preventDefault();
                    (button.current ?? fallback.current)?.focus();
                } : undefined}>
                    <SheetHeader className={renderTrigger ? "shrink-0 flex-row flex-wrap items-center justify-between gap-2 border-b py-3 pr-12" : undefined}>
                        <SheetTitle>Persetujuan Rekomendasi</SheetTitle>
                        <SheetDescription className={renderTrigger ? "sr-only" : undefined}>Setujui, tolak, atau konfirmasi kosong untuk banyak unit sekaligus.</SheetDescription>
                        <MonthFilter compact={!!renderTrigger} options={options} months={months} onChange={setMonths} />
                    </SheetHeader>
                    <div className={cn("flex flex-col gap-3 px-4", renderTrigger && "min-h-0 flex-1 overflow-y-auto")}>
                        {dialog === null && attempt && lastDialog.current && (
                            <MutationOutcomeNotice title={ATTEMPT_TITLES[attempt.phase]} actionLabel="Buka Dialog" onAction={() => { lastSave.current = null; setDialog(lastDialog.current); }} />
                        )}
                        {renderTrigger && <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-md bg-muted p-2.5">
                            <div className="min-w-0 flex-1 text-xs">
                                <strong>{counts ? `${counts.ready} rekomendasi siap` : "Jumlah belum tersedia"}</strong>
                                <p className="mt-1 text-[11px] text-muted-foreground">Semua grup pada bulan terpilih</p>
                            </div>
                            <BulkButton label="Setujui Semua" showCount={false} state={bulk.approveAll} variant="outline"
                                onPress={press.approveAll} onPoint={() => setPointed("approveAll")} />
                            {pointed === "approveAll" && reason && <p role="status" className="w-full text-xs">{reason}</p>}
                        </div>}
                        <Tabs value={filter} onValueChange={(next) => setFilter(SHEET_TABS.find((candidate) => candidate.filter === next)?.filter ?? "ALL")}>
                            <TabsList className={renderTrigger ? "grid h-auto w-full grid-cols-6 gap-1 bg-transparent p-0 sm:grid-cols-5" : undefined}>
                                {SHEET_TABS.map((candidate) => (
                                    <TabsTrigger key={candidate.filter} value={candidate.filter}
                                        className={renderTrigger ? "h-11 min-w-0 bg-muted/50 px-1 text-xs text-primary max-sm:col-span-2 max-sm:[&:nth-child(n+4)]:col-span-3 sm:h-9 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground" : undefined}>
                                        {counts ? `${candidate.label} (${counts[candidate.countKey]})` : candidate.label}
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                            <TabsContent value={filter} className={cn("flex flex-col", renderTrigger ? "gap-1" : "gap-3 pt-3")}>
                                {!renderTrigger && <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm text-muted-foreground">{selectedRows.length} dipilih</span>
                                    {selectionActions}
                                    <BulkButton label="Setujui Semua yang Siap" state={bulk.approveAll} variant="outline" onPress={press.approveAll} onPoint={() => setPointed("approveAll")} />
                                </div>}
                                {!renderTrigger && reason && <p role="status" className="text-xs text-muted-foreground">{reason}</p>}
                                {goneCount > 0 && (
                                    <p role="status" className="text-xs text-muted-foreground">{goneCount} pilihan tidak lagi ada di daftar. Pilih lagi bila perlu.</p>
                                )}
                                {unverifiedCount > 0 && (
                                    <p role="status" className="text-xs text-muted-foreground">{unverifiedCount} pilihan belum terverifikasi. {renderTrigger ? "Pilih Muat Lagi untuk memeriksanya." : "Muat lebih banyak untuk memeriksanya."}</p>
                                )}
                                {listError && (
                                    <Alert variant="destructive">
                                        <AlertDescription className="flex items-center justify-between gap-3">
                                            <span>Daftar unit tidak dapat dimuat</span>
                                            <Button type="button" variant="outline" size="sm" onClick={reload}>Coba Lagi</Button>
                                        </AlertDescription>
                                    </Alert>
                                )}
                                {units.isPending && !listError ? (
                                    <div aria-label="Memuat daftar unit" aria-busy="true" className="flex flex-col gap-2">
                                        <Skeleton className="h-8 w-full" />
                                        <Skeleton className="h-8 w-full" />
                                        <Skeleton className="h-8 w-full" />
                                    </div>
                                ) : rows.length === 0 && !listError ? (
                                    <p className="py-6 text-center text-sm text-muted-foreground">{renderTrigger ? <>{EMPTY_MESSAGES[tab.filter]}<span className="block text-xs">Periksa tab lain atau ubah bulan.</span></> : tab.emptyText}</p>
                                ) : (
                                    <RecommendationSheetTable responsive={!!renderTrigger} total={counts?.[tab.countKey]} rows={rows} selectedKeys={selectedKeys} onToggle={toggleRow} onToggleAll={toggleAll} onOpenUnit={() => changeOpen(false)} />
                                )}
                                {units.isFetchNextPageError && (
                                    <Alert variant="destructive"><AlertDescription>Halaman berikutnya tidak dapat dimuat</AlertDescription></Alert>
                                )}
                                {units.hasNextPage && (
                                    <Button type="button" variant="outline" size="sm" className="self-center" disabled={units.isFetchingNextPage} onClick={() => void units.fetchNextPage()}>
                                        {renderTrigger ? "Muat Lagi" : "Muat lebih banyak"}
                                    </Button>
                                )}
                            </TabsContent>
                        </Tabs>
                    </div>
                    {renderTrigger ? <RecommendationSelectionFooter count={selected.size} bulk={bulk} press={press}
                        point={setPointed} reason={pointed === "approveAll" ? null : reason}
                        clear={() => { setSelected(new Map()); setVerdicts(new Map()); setPointed(null); }} />
                    : <SheetFooter className="flex-row justify-end gap-2">
                        <Button type="button" variant="ghost" onClick={() => changeOpen(false)}>Tutup</Button>
                        <BulkButton label="Setujui" state={bulk.approve} variant="success" onPress={press.approve} onPoint={() => setPointed("approve")} />
                    </SheetFooter>}
                </SheetContent>
            </Sheet>
            {[...keptReads].map(([key, read]) => <RecommendationUnitReadKeeper key={key} query={read} />)}
            <RecommendationSheetDialogs dialog={dialog} base={base} sheetMonths={months} />
        </>
    );
}
