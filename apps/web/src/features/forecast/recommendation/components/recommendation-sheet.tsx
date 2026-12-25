import { useEffect, useMemo, useRef, useState } from "react";
import { recommendationUnitKey, type RecommendationUnitsFilterDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAtomValue } from "jotai";
import { isActAsAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn } from "@/lib/utils";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import { recommendationKeys } from "../recommendation.queries";
import { useRecommendationCommandSlot, useRecommendationUnits } from "../use.recommendation";
import type { ApproveMonth } from "./recommendation-approve-dialog";
import { RecommendationSheetDialogs, type SheetDialog } from "./recommendation-sheet-dialogs";
import {
    isConfirmableEmpty,
    isWaitingApproval,
    SHEET_TABS,
    sheetApproveRows,
    sheetBulkStates,
    sheetMonthOptions,
    sheetRowCause,
    type SheetBulkState,
    type SheetCounts,
    type SheetRow,
} from "./recommendation-sheet-rows";
import { RecommendationSheetTable } from "./recommendation-sheet-table";
import { UNCERTAIN_TITLE } from "./recommendation-result";

type BulkId = "approve" | "reject" | "confirmEmpty" | "approveAll";

const monthKey = ({ month, year }: ApproveMonth): string => `${year}-${month}`;
const ATTEMPT_TITLES = { sending: "Permintaan sedang dikirim", uncertain: UNCERTAIN_TITLE, failed: "Permintaan ditolak server" } as const;

/** The filter "Bulan": up to 12 months, never fewer than one. The selection of rows stays when the months change (ui.md → Screen design decisions). */
function MonthFilter({ options, months, onChange }: { options: ApproveMonth[]; months: ApproveMonth[]; onChange: (months: ApproveMonth[]) => void }) {
    const chosen = new Set(months.map(monthKey));
    const toggle = (option: ApproveMonth, checked: boolean) => {
        const next = options.filter((candidate) => (monthKey(candidate) === monthKey(option) ? checked : chosen.has(monthKey(candidate))));
        if (next.length > 0) onChange(next);
    };
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="self-start">
                    Bulan: {months.map(({ month, year }) => formatSignOffPeriod(month, year)).join(", ")}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" aria-label="Pilih bulan" className="grid w-64 gap-2">
                {options.map((option) => {
                    const id = `sheet-month-${monthKey(option)}`;
                    return (
                        <div key={id} className="flex items-center gap-2">
                            <Checkbox id={id} checked={chosen.has(monthKey(option))} disabled={chosen.has(monthKey(option)) && chosen.size === 1} onCheckedChange={(next) => toggle(option, next === true)} />
                            <Label htmlFor={id} className="text-sm font-normal">{formatSignOffPeriod(option.month, option.year)}</Label>
                        </div>
                    );
                })}
            </PopoverContent>
        </Popover>
    );
}

/** A bulk button that explains itself: disabled by `aria-disabled`, so a click or a pointer on it names the reason (DS-G05). */
function BulkButton({ label, state, variant, onPress, onPoint }: {
    label: string;
    state: SheetBulkState;
    variant: "default" | "outline" | "success" | "destructive";
    onPress: () => void;
    onPoint: () => void;
}) {
    return (
        <Button
            type="button"
            size="sm"
            variant={state.enabled ? variant : "outline"}
            aria-disabled={!state.enabled}
            className={cn(!state.enabled && "cursor-not-allowed opacity-50")}
            onClick={() => { onPoint(); if (state.enabled) onPress(); }}
            onMouseEnter={onPoint}
            onFocus={onPoint}
        >
            {label} ({state.count})
        </Button>
    );
}

/**
 * The side panel "Persetujuan Bulan" (ui.md → Persetujuan Bulan): a worklist of the units of the chosen months with the
 * server tabs, the append list, and the four bulk buttons. The host stays mounted, so it owns the attempt slot of the
 * dialogs that it opens (L547). The button that opens it shows only for `forecast:rm:approve`.
 */
/** A ticked row with the list read that it came from: a later read of the same list can prove that the unit is gone (R3-R1-F5). */
interface SelectedRow {
    row: SheetRow;
    readKey: string;
    readAt: number;
}

export function RecommendationMonthSheet({ readMonth }: { readMonth: ApproveMonth }) {
    const { has } = usePermissions();
    const actAs = useAtomValue(isActAsAtom);
    const slot = useRecommendationCommandSlot();
    const options = useMemo(() => sheetMonthOptions(readMonth), [readMonth]);
    const [open, setOpen] = useState(false);
    const [months, setMonths] = useState<ApproveMonth[]>([readMonth]);
    const [filter, setFilter] = useState<RecommendationUnitsFilterDTO>("ALL");
    const [selected, setSelected] = useState<ReadonlyMap<string, SelectedRow>>(new Map());
    const [pointed, setPointed] = useState<BulkId | null>(null);
    const [dialog, setDialog] = useState<SheetDialog | null>(null);
    const lastDialog = useRef<SheetDialog | null>(null);
    const [savedStale, setSavedStale] = useState(false);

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
    const { selectedRows, goneCount } = useMemo(() => {
        const position = new Map(rows.map((row, index) => [recommendationUnitKey(row.unit), index] as const));
        const settled = open && units.data !== undefined && !units.isFetching;
        const taken: Array<{ row: SheetRow; index: number }> = [];
        let gone = 0;
        [...selected].forEach(([key, entry], order) => {
            const index = position.get(key);
            if (index === undefined && settled && entry.readKey === readKey && units.dataUpdatedAt >= entry.readAt) {
                gone += 1;
                return;
            }
            taken.push({ row: index === undefined ? entry.row : rows[index]!, index: index ?? rows.length + order });
        });
        return { selectedRows: taken.sort((a, b) => a.index - b.index).map((item) => item.row), goneCount: gone };
    }, [selected, rows, open, units.data, units.isFetching, units.dataUpdatedAt, readKey]);
    const bulk = sheetBulkStates({ selected: selectedRows, counts, actAs });
    const selectedKeys = useMemo(() => new Set(selected.keys()), [selected]);

    const openDialog = (next: SheetDialog) => {
        lastDialog.current = next;
        setDialog(next);
    };
    // A selected row that a button leaves out is named with its cause before the run (DS-G05, ui.md:326).
    const skippedOf = (taken: (row: SheetRow) => boolean) => selectedRows.filter((row) => !taken(row)).map((row) => ({ label: row.label, cause: sheetRowCause(row) }));
    const press: Record<BulkId, () => void> = {
        approve: () => openDialog({ kind: "approve-selection", ...sheetApproveRows(selectedRows) }),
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

    const toggleRow = (row: SheetRow, checked: boolean) => setSelected((previous) => {
        const next = new Map(previous);
        if (checked) next.set(recommendationUnitKey(row.unit), { row, readKey, readAt: units.dataUpdatedAt });
        else next.delete(recommendationUnitKey(row.unit));
        return next;
    });
    const toggleAll = (checked: boolean) => setSelected((previous) => {
        const next = new Map(previous);
        for (const row of rows) {
            if (checked) next.set(recommendationUnitKey(row.unit), { row, readKey, readAt: units.dataUpdatedAt });
            else next.delete(recommendationUnitKey(row.unit));
        }
        return next;
    });
    const changeOpen = (next: boolean) => {
        setOpen(next);
        // The Sheet opens on the month that the screen shows now, also after the period changed while it was closed (R3-R1-F8).
        if (next) setMonths([readMonth]);
        if (!next) {
            setSelected(new Map());
            setPointed(null);
        }
    };

    const reload = () => void units.refetch();
    const base = {
        slot,
        onClose: () => setDialog(null),
        onReload: reload,
        refreshQueryKeys: [recommendationKeys.units(query)],
        // A write committed: its rows are not what the user selected any more.
        onRefreshResult: (fresh: boolean) => { setSavedStale(!fresh); setSelected(new Map()); },
        savedStale,
        onRetryRefresh: () => void units.refetch().then((result) => setSavedStale(result.isError)),
    };

    if (!has(PERMISSIONS.forecastRm.approve)) return null;

    const tab = SHEET_TABS.find((candidate) => candidate.filter === filter) ?? SHEET_TABS[0]!;
    const attempt = slot.attempt;
    const listError = units.isError && !units.isFetchNextPageError;
    const reason = pointed === null ? null : bulk[pointed].reason;

    return (
        <>
            <Button type="button" variant="outline" size="sm" onClick={() => changeOpen(true)}>Persetujuan Bulan</Button>
            <Sheet open={open} onOpenChange={changeOpen}>
                <SheetContent className="w-full gap-3 sm:max-w-5xl">
                    <SheetHeader>
                        <SheetTitle>Persetujuan Rekomendasi</SheetTitle>
                        <SheetDescription>Setujui, tolak, atau konfirmasi kosong untuk banyak unit sekaligus.</SheetDescription>
                        <MonthFilter options={options} months={months} onChange={setMonths} />
                    </SheetHeader>
                    <div className="flex flex-col gap-3 px-4">
                        {savedStale && dialog === null && (
                            <MutationOutcomeNotice title="Tersimpan, tetapi data gagal dimuat ulang" actionLabel="Coba Lagi" onAction={base.onRetryRefresh} />
                        )}
                        {dialog === null && attempt && lastDialog.current && (
                            <MutationOutcomeNotice title={ATTEMPT_TITLES[attempt.phase]} actionLabel="Buka Dialog" onAction={() => setDialog(lastDialog.current)} />
                        )}
                        <Tabs value={filter} onValueChange={(next) => setFilter(SHEET_TABS.find((candidate) => candidate.filter === next)?.filter ?? "ALL")}>
                            <TabsList>
                                {SHEET_TABS.map((candidate) => (
                                    <TabsTrigger key={candidate.filter} value={candidate.filter}>
                                        {counts ? `${candidate.label} (${counts[candidate.countKey]})` : candidate.label}
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                            <TabsContent value={filter} className="flex flex-col gap-3 pt-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm text-muted-foreground">{selectedRows.length} dipilih</span>
                                    <BulkButton label="Konfirmasi Kosong" state={bulk.confirmEmpty} variant="outline" onPress={press.confirmEmpty} onPoint={() => setPointed("confirmEmpty")} />
                                    <BulkButton label="Tolak" state={bulk.reject} variant="destructive" onPress={press.reject} onPoint={() => setPointed("reject")} />
                                    <BulkButton label="Setujui Semua yang Siap" state={bulk.approveAll} variant="outline" onPress={press.approveAll} onPoint={() => setPointed("approveAll")} />
                                </div>
                                {reason && <p role="status" className="text-xs text-muted-foreground">{reason}</p>}
                                {goneCount > 0 && (
                                    <p role="status" className="text-xs text-muted-foreground">{goneCount} pilihan tidak lagi ada di daftar. Pilih lagi bila perlu.</p>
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
                                    <p className="py-6 text-center text-sm text-muted-foreground">{tab.emptyText}</p>
                                ) : (
                                    <RecommendationSheetTable rows={rows} selectedKeys={selectedKeys} onToggle={toggleRow} onToggleAll={toggleAll} />
                                )}
                                {units.isFetchNextPageError && (
                                    <Alert variant="destructive"><AlertDescription>Halaman berikutnya tidak dapat dimuat</AlertDescription></Alert>
                                )}
                                {units.hasNextPage && (
                                    <Button type="button" variant="outline" size="sm" className="self-center" disabled={units.isFetchingNextPage} onClick={() => void units.fetchNextPage()}>
                                        Muat lebih banyak
                                    </Button>
                                )}
                            </TabsContent>
                        </Tabs>
                    </div>
                    <SheetFooter className="flex-row justify-end gap-2">
                        <Button type="button" variant="ghost" onClick={() => changeOpen(false)}>Tutup</Button>
                        <BulkButton label="Setujui" state={bulk.approve} variant="success" onPress={press.approve} onPoint={() => setPointed("approve")} />
                    </SheetFooter>
                </SheetContent>
            </Sheet>
            <RecommendationSheetDialogs dialog={dialog} base={base} sheetMonths={months} />
        </>
    );
}
