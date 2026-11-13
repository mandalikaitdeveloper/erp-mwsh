import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
// apps/web/src/features/forecast/rm/components/index.tsx
import { useEffect, useMemo, useState } from "react";
import { Search, Play, Lock, LockOpen, Download, Printer, FilterX, CalendarRange, Eye, EyeOff, RotateCcw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionUnfinalizeForecastRm, useForecastRmQuery, useForecastRmTableState } from "../use.rm";
import { UnfinalizeForecastDialog } from "@/features/forecast/components/unfinalize-dialog";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { BufferChip } from "./buffer-chip";
import { RunForecastRmDialog } from "./run-dialog";
import { FinalizeForecastRmDialog } from "./finalize-dialog";
import { SafetyRatioDialog } from "./safety-ratio-dialog";
import { BulkResetConfirmDialog } from "./bulk-reset-confirm-dialog";
import { ResetConfirmDialog } from "./reset-confirm-dialog";
import { WorkOrderDialog } from "./work-order-dialog";
import { RecommendationWorkOrderDialog } from "./recommendation-work-order-dialog";
import { WorkOrderHistoryDialog } from "./work-order-history-dialog";
import { OpenPoDialog, type OpenPoTarget } from "./open-po-dialog";
import { deriveOpenPoPeriods } from "./open-po-columns";
import { getForecastRmColumns } from "./columns";
import { getRmRecommendationColumns, hasProdevReservation } from "./recommendation-columns";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RmWorkOrderReviewDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { useAuthQuery } from "@/features/auth/use.auth";
import { usePermissions } from "@/features/auth/use.permissions";
import { useActionRmPlanningHorizon, useActionRmPlanningReset, useActionRmPlanningVisibility, useFormRmPlanningOverride } from "../use.planning";
import { planningSelectionKey, selectPlanningRows } from "../planning-state";
import { useActionRmPlanningReport } from "../use.planning-report";
import { useSalesHistoryView } from "../../use.sales-history-view";
import { visibleRmPlanningColumns } from "../planning-report";
import { PlanningToolbar } from "./planning-toolbar";
import { useRecommendationBulkApprove } from "../use.recommendation-bulk";
import { BulkApproveDialog } from "@/features/purchase/po/candidates/components/bulk-approve-dialog";
import { BulkMaterialDialog, type RmBulkAction } from "./bulk-material-dialog";
import { NeedOverrideDialog } from "./need-override-dialog";
import { BulkHorizonDialog } from "./bulk-horizon-dialog";
import { BulkHorizonMaterialDialog } from "./bulk-horizon-material-dialog";
import { RecommendationHorizonFilters } from "./recommendation-horizon-filters";

const STATUS_OPTIONS = [
    { label: "Draft", value: "DRAFT" },
    { label: "Adjusted", value: "ADJUSTED" },
    { label: "Finalized", value: "FINALIZED" },
];

// Same states as the Status WO column of the Recommendation table.
const WORK_ORDER_REVIEW_OPTIONS: { label: string; value: RmWorkOrderReviewDTO }[] = [
    { label: "Kosong", value: "EMPTY" },
    { label: "Pending", value: "PENDING" },
    { label: "Koreksi", value: "CORRECTION" },
    { label: "Approved", value: "APPROVED" },
];

function useForecastRmDialogs() {
    const [runOpen, setRunOpen] = useState(false);
    const [runRow, setRunRow] = useState<ResponseForecastRmDTO | null>(null);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const [unfinalizeOpen, setUnfinalizeOpen] = useState(false);
    const [safetyRatioRow, setSafetyRatioRow] = useState<ResponseForecastRmDTO | null>(null);
    const [resetRow, setResetRow] = useState<ResponseForecastRmDTO | null>(null);
    const [bulkResetOpen, setBulkResetOpen] = useState(false);
    const [workOrderRow, setWorkOrderRow] = useState<ResponseForecastRmDTO | null>(null);
    const [historyRow, setHistoryRow] = useState<ResponseForecastRmDTO | null>(null);

    return {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        unfinalizeOpen, setUnfinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
        workOrderRow, setWorkOrderRow,
        historyRow, setHistoryRow,
    };
}

export function ForecastRmList() {
    usePageTitle("Forecast RM");
    const table = useForecastRmTableState();
    const { user } = useAuthQuery();
    const canAdjust = usePermissions().has(PERMISSIONS.forecastRm.adjust);
    const horizonMutation = useActionRmPlanningHorizon();
    const overrideMutation = useFormRmPlanningOverride();
    const resetMutation = useActionRmPlanningReset();
    const visibilityMutation = useActionRmPlanningVisibility();
    const report = useActionRmPlanningReport();
    const unfinalize = useActionUnfinalizeForecastRm();
    const [horizonOpen, setHorizonOpen] = useState(false);
    const [horizonRow, setHorizonRow] = useState<ResponseForecastRmDTO | null>(null);
    const [needTarget, setNeedTarget] = useState<{ row: ResponseForecastRmDTO; period: { month: number; year: number } } | null>(null);
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
    const [reviewSlug, setReviewSlug] = useState<string | null>(null);
    const { data: forecasts, meta, isLoading, isError } = useForecastRmQuery(table.queryParams);
    const { data: settings } = useGlobalSettings();
    const fgForecastActive = settings?.fg_forecast_active ?? true;
    const safetyWindowMonths = settings?.safety_window_months ?? 4;
    // The shown Sales History months follow the display filter of Forecast FG (one per-browser
    // preference, changed on the Forecast FG page), not the calculation months of Forecast Settings.
    const [salesHistoryMonths] = useSalesHistoryView();
    const {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        unfinalizeOpen, setUnfinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
        workOrderRow, setWorkOrderRow,
        historyRow, setHistoryRow,
    } = useForecastRmDialogs();
    const reportSelection = useTableReportSelection({ actor: user?.id ?? null, dataset: `forecast.rm.${table.group ?? "ALL"}`, query: Object.fromEntries(Object.entries(table.queryParams).filter(([key]) => !["selected_rm_slugs", "export_columns", "export_mode"].includes(key))) });
    const { rowSelection, onRowSelectionChange: setRowSelection } = reportSelection;
    const [bulkAction, setBulkAction] = useState<RmBulkAction | null>(null);
    const [bulkRows, setBulkRows] = useState<ResponseForecastRmDTO[] | null>(null);
    const [openPoTarget, setOpenPoTarget] = useState<OpenPoTarget | null>(null);
    const selectedIds = reportSelection.selectedIds;
    const selectedRows = (forecasts ?? []).filter((r) => selectedIds.includes(r.rm_slug));

    const selection = selectPlanningRows(forecasts ?? [], rowSelection);
    const selectionKey = planningSelectionKey(table.queryParams, fgForecastActive);
    useEffect(() => {
        setBulkAction(null); setBulkRows(null);
        setNeedTarget(null); setHorizonOpen(false); setHorizonRow(null);
        setOpenPoTarget(null); setWorkOrderRow(null); setSafetyRatioRow(null);
        setResetRow(null); setBulkResetOpen(false); setRunOpen(false); setRunRow(null); setFinalizeOpen(false); setUnfinalizeOpen(false);
        setHistoryRow(null); setReviewSlug(null);
    }, [selectionKey]);
    // Bulk WO approval of the selected rows of this page (wo-single-approval AC24); the key drops results of an old view.
    const approvalViewKey = JSON.stringify([user?.id, selectionKey]);
    const bulkApprove = useRecommendationBulkApprove(table.group ? selectedRows : [], approvalViewKey, { month: table.start_month, year: table.start_year });
    const changeVisibility = (hidden: boolean) => {
        const slugs = hidden ? selection.hideSlugs : selection.unhideSlugs;
        if (!canAdjust || !slugs.length || slugs.length > 500 || visibilityMutation.isPending) return;
        visibilityMutation.mutate({ rm_slugs: slugs, month: table.start_month, year: table.start_year, hidden }, { onSuccess: () => setRowSelection({}) });
    };
    const chooseBulkMaterials = (rows: ResponseForecastRmDTO[], action: RmBulkAction) => {
        if (!canAdjust || !rows.length || rows.length > 500) return;
        setBulkAction(null);
        if (action === "horizon") { setBulkRows(rows); setHorizonRow(null); setHorizonOpen(true); }
        else if (action === "reset") { setBulkRows(rows); setBulkResetOpen(true); }
        else {
            setBulkRows(null);
            if (!visibilityMutation.isPending) visibilityMutation.mutate({ rm_slugs: rows.map(row => row.rm_slug), month: table.start_month, year: table.start_year, hidden: action === "hide" });
        }
    };

    const periods = useMemo(
        () => Array.from({ length: table.horizon }, (_, i) => {
            const d = new Date(table.start_year, table.start_month - 1 + i, 1);
            return { month: d.getMonth() + 1, year: d.getFullYear() };
        }),
        [table.horizon, table.start_month, table.start_year],
    );
    const openPoPeriods = useMemo(
        () => deriveOpenPoPeriods(
            (forecasts ?? []).map((row) => row.open_po_monthly),
            { month: table.start_month, year: table.start_year },
            table.po_months,
        ),
        [forecasts, table.start_month, table.start_year, table.po_months],
    );

    const showProdevReservation = hasProdevReservation(forecasts);

    const columns = useMemo(
        () => {
          const options: Parameters<typeof getForecastRmColumns>[0] = {
            periods,
            planningMode: Boolean(table.group),
            onEditNeed: (row, period) => setNeedTarget({ row, period }),
            onEditSafetyRatio: setSafetyRatioRow,
            onRunRow: (row) => { setRunRow(row); setRunOpen(true); },
            onResetRow: setResetRow,
            onWorkOrder: setWorkOrderRow,
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
            fgForecastActive,
            safetyWindowMonths,
            salesHistoryMonths,
            openPoPeriods,
            onOpenPoCell: (row, period) => setOpenPoTarget({ rm_slug: row.rm_slug, rm_name: row.rm_name, month: period.month, year: period.year }),
          };
          return table.group ? getRmRecommendationColumns({ ...options, group: table.group, onEditHorizon: (row) => { setHorizonRow(row); setHorizonOpen(true); }, onReviewWorkOrder: (row) => setReviewSlug(row.rm_slug), showProdevReservation, approvalFailures: bulkApprove.failures }) : getForecastRmColumns(options);
        },
        [periods, openPoPeriods, table.group, table.sortBy, table.sortOrder, table.onSort, fgForecastActive, safetyWindowMonths, salesHistoryMonths, showProdevReservation, bulkApprove.failures],
    );

    const reportColumnIds = visibleRmPlanningColumns(visibleColumnIds ?? columns.flatMap((column) => column.id ? [column.id] : []));
    const reportOptions = {
        // CSV and print show the Sales History months that the screen shows (the Forecast FG display filter).
        query: { ...table.queryParams, sales_history_view: salesHistoryMonths }, columnIds: reportColumnIds, selectedSlugs: [],
        preparedBy: user ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" } : undefined,
    };
    // The PDF always shows physical stock after Net Stock and leaves out the Purchasing correction.
    const recommendationPrintColumns: typeof reportColumnIds = reportColumnIds.filter(id => id !== "current_stock" && id !== "recommendation_correction");
    const netStockIndex = recommendationPrintColumns.indexOf("net_stock");
    recommendationPrintColumns.splice(netStockIndex >= 0 ? netStockIndex + 1 : recommendationPrintColumns.length, 0, "current_stock");
    const printReportOptions = {
        ...reportOptions,
        columnIds: table.group ? recommendationPrintColumns : reportColumnIds,
    };
    return (
        <div className="flex min-w-0 w-full flex-col gap-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground">{table.group ? `Rekomendasi ${table.group === "FP_IMPORT" ? "FP Import" : table.group === "FP_LOCAL" ? "FP Local" : table.group === "TESTER" ? "Kertas Tester" : "FFO"}` : "Master RM"}</h1>
                        {table.group === "TESTER" && forecasts?.some(row => row.planning?.anchor?.anchor_overridden) && (
                            <Badge variant="outline" className="border-warning/40 bg-warning/10 text-xs text-warning">Anchor di-override</Badge>
                        )}
                        {!fgForecastActive && <BufferChip />}
                    </div>
                    <p className="text-sm text-muted-foreground">{table.group ? (fgForecastActive ? "Kebutuhan bahan dari Forecast FG dan resep, Safety Stock, stok, serta Open PO." : "Forecast bahan baku dari Sales, Safety Stock, stok, serta Open PO.") : "Forecast bahan baku dari Sales, Safety Stock, dan stok."}</p>
                </div>
                        <div aria-label="Aksi Forecast RM" className="flex w-full shrink-0 flex-wrap items-center gap-2 md:w-auto md:justify-end">
                            <Button size="sm" variant="outline" className="font-bold shadow-none" disabled={report.isPending || isLoading || isError || !forecasts?.length || !visibleColumnIds} onClick={() => void report.exportCsv(reportOptions)}>
                                <Download className="h-4 w-4 mr-2" /> CSV
                            </Button>
                            <Button size="sm" variant="outline" className="font-bold shadow-none" disabled={report.isPending || isLoading || isError || !forecasts?.length || !visibleColumnIds} onClick={() => void report.printPdf(printReportOptions)}>
                                <Printer className="h-4 w-4 mr-2" /> Print PDF
                            </Button>
                            <Can perm={PERMISSIONS.forecastRm.finalize}>
                                <Button size="sm" variant="outline" className="font-bold shadow-none text-warning hover:bg-warning/10 border-warning/25" onClick={() => setFinalizeOpen(true)}>
                                    <Lock className="h-4 w-4 mr-2" /> Finalize Periode
                                </Button>
                            </Can>
                            <Can perm={PERMISSIONS.forecastRm.unfinalize}>
                                <Button size="sm" variant="outline" className="font-bold shadow-none text-warning hover:bg-warning/10 border-warning/25" onClick={() => setUnfinalizeOpen(true)}>
                                    <LockOpen className="h-4 w-4 mr-2" /> Unfinalize Periode
                                </Button>
                            </Can>
                            {!fgForecastActive && <Can perm={PERMISSIONS.forecastRm.run}>
                                <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" onClick={() => { setRunRow(null); setRunOpen(true); }}>
                                    <Play className="h-4 w-4 mr-2" /> Run Forecast
                                </Button>
                            </Can>}
                        </div>
            </div>

            <Card className="min-w-0 rounded-md border-border shadow-none">
                <CardHeader className="gap-4 p-4 pb-0 md:p-6 md:pb-0">
                    <div role="group" aria-label="Filter Forecast RM" className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4">
                        <div className={`grid min-w-0 flex-1 grid-cols-1 items-end gap-3 sm:grid-cols-2 ${table.group ? "xl:grid-cols-[minmax(12rem,2fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(12rem,1.5fr)_minmax(8rem,1fr)_minmax(8rem,1fr)]" : "xl:grid-cols-[minmax(12rem,2fr)_minmax(8rem,1fr)_minmax(12rem,1.5fr)_minmax(8rem,1fr)]"}`}>
                            <div className="min-w-0">
                            <Label htmlFor="rm-forecast-search" className="mb-1 block text-[10px] font-extrabold uppercase text-muted-foreground">Cari bahan baku</Label>
                            <InputGroup className="h-9 w-full bg-card">
                                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput id="rm-forecast-search" aria-label="Cari Forecast RM" placeholder="Cari kode atau nama RM..." value={table.search} className="h-9 text-xs font-medium" onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            </div>
                            <div className="w-full">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                                <SelectFilter value={table.status} options={STATUS_OPTIONS} placeholder="Semua Status" onChange={(value) => table.setStatus(value as ResponseForecastRmDTO["monthly_data"][number]["status"])} onReset={() => table.setStatus(undefined)} />
                            </div>
                            {table.group && <div className="w-full">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status WO</Label>
                                <SelectFilter aria-label="Filter Status WO" value={table.workOrderReview} options={WORK_ORDER_REVIEW_OPTIONS} placeholder="Semua" onChange={(value) => table.setWorkOrderReview(value as RmWorkOrderReviewDTO)} onReset={() => table.setWorkOrderReview(undefined)} />
                            </div>}
                            <div className="w-full">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Periode Mulai</Label>
                                <div className="flex">
                                    <Select value={String(table.start_month)} onValueChange={(v) => table.setStartPeriod(Number(v), table.start_year)}>
                                        <SelectTrigger className="h-9 w-full rounded-r-none bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                        <SelectContent>{FORECAST_MONTH_NAMES.map((name, i) => <SelectItem key={i + 1} value={String(i + 1)}>{name}</SelectItem>)}</SelectContent>
                                    </Select>
                                    <Select value={String(table.start_year)} onValueChange={(v) => table.setStartPeriod(table.start_month, Number(v))}>
                                        <SelectTrigger className="h-9 w-full rounded-l-none border-l-0 bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                        <SelectContent>{YEAR_OPTIONS.map((option) => <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>)}</SelectContent>
                                    </Select>
                                </div>
                            </div>
                            {table.group
                                ? <RecommendationHorizonFilters group={table.group} needHorizon={table.horizon} openPoMonths={table.po_months} />
                                : <div className="w-full">
                                    <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon forecast</Label>
                                    <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                                        <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                        <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
                                    </Select>
                                </div>}
                            {(table.visibility !== "VISIBLE" || table.status || table.workOrderReview || table.search) && (
                                <Button variant="ghost" size="sm" onClick={table.resetFilters} className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground">
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                        </div>
                        {(table.group || !fgForecastActive) && <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                            {table.group && <Button size="sm" variant="ghost" className="h-9 self-start px-2 text-xs font-semibold" onClick={() => table.setVisibility(table.visibility === "HIDDEN" ? "VISIBLE" : "HIDDEN")}>
                                {table.visibility === "HIDDEN" ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
                                {table.visibility === "HIDDEN" ? "Kembali ke rekomendasi" : "Lihat RM tersembunyi"}
                            </Button>}
                            <div role="group" aria-label="Aksi bulk RM" className="flex flex-wrap items-center gap-2 sm:ml-auto sm:justify-end">
                                <Can perm={PERMISSIONS.forecastRm.adjust}>
                                    {table.group && <>
                                        <Button size="sm" variant="outline" className="h-9 bg-card text-xs font-bold" disabled={isLoading || isError || !forecasts?.length} onClick={() => setBulkAction("horizon")}><CalendarRange className="size-4" aria-hidden />Bulk horizon</Button>
                                        <Button size="sm" variant="outline" className="h-9 bg-card text-xs font-bold" disabled={isLoading || isError || visibilityMutation.isPending} onClick={() => setBulkAction(table.visibility === "HIDDEN" ? "show" : "hide")}>
                                            {table.visibility === "HIDDEN" ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
                                            {table.visibility === "HIDDEN" ? "Tampilkan RM" : "Hide RM"}
                                        </Button>
                                    </>}
                                    {!fgForecastActive && <Button size="sm" variant="outline" className="h-9 border-destructive/25 bg-card text-xs font-bold text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={isLoading || isError || !forecasts?.length} onClick={() => setBulkAction("reset")}><RotateCcw className="size-4" aria-hidden />Bulk Reset</Button>}
                                </Can>
                            </div>
                        </div>}
                    </div>
                </CardHeader>
                <CardContent className="min-w-0 space-y-4 px-4 md:px-6">
                    <PlanningToolbar planningActions={Boolean(table.group)} selectedCount={reportSelection.selectedCount} actionCount={selection.slugs.length} hideCount={selection.hideSlugs.length} unhideCount={selection.unhideSlugs.length} onHorizon={() => setHorizonOpen(true)} onVisibility={changeVisibility} onClear={reportSelection.clearSelection} onReset={!fgForecastActive ? () => setBulkResetOpen(true) : undefined} isPending={visibilityMutation.isPending || horizonMutation.isPending}
                        approvalAction={table.group ? <BulkApproveDialog key={approvalViewKey} eligible={bulkApprove.eligible} skipped={bulkApprove.skipped} offPageCount={selectedIds.length - selectedRows.length} isPending={bulkApprove.isPending} onApprove={bulkApprove.approve} /> : undefined}
                        reportActions={<GenericReportActions scope="SELECTED" selectedCount={reportSelection.selectedCount} isPending={report.isPending} onCsv={() => void report.exportCsv({ ...reportOptions, scope: "SELECTED", selectedSlugs: reportSelection.selectedIds })} onPrint={() => void report.printPdf({ ...printReportOptions, scope: "SELECTED", selectedSlugs: reportSelection.selectedIds })} />}
                    />
                    {isLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : isError ? (
                        <p className="text-sm text-destructive">Gagal memuat data forecast RM.</p>
                    ) : !forecasts || forecasts.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-muted/30 py-12 text-center">
                            <Search className="h-6 w-6 text-muted-foreground" />
                            <p className="text-sm font-bold text-foreground">Tidak ada data forecast RM</p>
                            <p className="text-xs text-muted-foreground">Sesuaikan periode mulai, horizon, atau filter pencarian.</p>
                        </div>
                    ) : (
                        <>
                            <DataTable
                                key={table.group ? "recommendation" : "master"}
                                tableId={table.group ? "rm-recommendation-table-v1" : "forecast-rm-table-v2"}
                                columns={columns}
                                onVisibleColumnIdsChange={setVisibleColumnIds}
                                data={forecasts}
                                page={table.queryParams.page ?? 1}
                                pageSize={table.queryParams.take ?? 25}
                                total={meta?.total ?? 0}
                                onPageChange={table.setPage}
                                onPageSizeChange={table.setPageSize}
                                getRowId={(row: ResponseForecastRmDTO) => row.rm_slug}
                                enableMultiSelect
                                rowSelection={rowSelection}
                                onRowSelectionChange={setRowSelection}
                                selectedCount={reportSelection.selectedCount}
                            />
                        </>
                    )}
                </CardContent>
            </Card>

            {!fgForecastActive && <RunForecastRmDialog open={runOpen} onOpenChange={setRunOpen} rm_slug={runRow?.rm_slug} rm_name={runRow?.rm_name} />}
            <FinalizeForecastRmDialog open={finalizeOpen} onOpenChange={setFinalizeOpen} defaultMonth={table.start_month} defaultYear={table.start_year} />
            <UnfinalizeForecastDialog
                open={unfinalizeOpen} onOpenChange={setUnfinalizeOpen}
                scopeLabel="Forecast RM" month={table.start_month} year={table.start_year}
                isPending={unfinalize.isPending}
                onConfirm={() => unfinalize.mutate({ month: table.start_month, year: table.start_year }, { onSuccess: () => setUnfinalizeOpen(false) })}
            />
            <SafetyRatioDialog open={!!safetyRatioRow} onOpenChange={(o) => !o && setSafetyRatioRow(null)} row={safetyRatioRow} month={table.start_month} year={table.start_year} />
            <ResetConfirmDialog open={!!resetRow} onOpenChange={(o) => !o && setResetRow(null)} rm_slug={resetRow?.rm_slug ?? ""} rm_name={resetRow?.rm_name ?? ""} month={table.start_month} year={table.start_year} />
            {bulkAction && bulkAction !== "reset"
                ? <BulkHorizonMaterialDialog action={bulkAction} query={table.queryParams} onClose={() => setBulkAction(null)} onChoose={chooseBulkMaterials} />
                : <BulkMaterialDialog action={bulkAction} rows={forecasts ?? []} onClose={() => setBulkAction(null)} onChoose={chooseBulkMaterials} />}
            {!fgForecastActive && <BulkResetConfirmDialog open={bulkResetOpen} onOpenChange={open => { setBulkResetOpen(open); if (!open) setBulkRows(null); }} rows={(bulkRows ?? selectedRows).map((r) => ({ rm_slug: r.rm_slug, rm_code: r.rm_code }))} month={table.start_month} year={table.start_year} onSuccess={() => { if (!bulkRows) setRowSelection({}); setBulkRows(null); }} />}
            <WorkOrderDialog
                row={workOrderRow}
                month={table.start_month}
                year={table.start_year}
                onOpenChange={(open) => !open && setWorkOrderRow(null)}
                onOpenHistory={() => setHistoryRow(workOrderRow)}
            />
            <RecommendationWorkOrderDialog
                row={forecasts?.find((row) => row.rm_slug === reviewSlug) ?? null}
                month={table.start_month}
                year={table.start_year}
                onOpenChange={(open) => !open && setReviewSlug(null)}
            />
            <WorkOrderHistoryDialog
                row={historyRow}
                month={table.start_month}
                year={table.start_year}
                onOpenChange={(open) => !open && setHistoryRow(null)}
            />
            <BulkHorizonDialog rmSlugs={horizonRow ? [horizonRow.rm_slug] : bulkRows ? bulkRows.map(row => row.rm_slug) : selection.slugs} materialName={horizonRow?.rm_name} startPeriod={{ month: table.start_month, year: table.start_year }} initialHorizon={horizonRow?.planning?.effective_horizon ?? table.horizon} open={horizonOpen} onOpenChange={(open) => { setHorizonOpen(open); if (!open) { setHorizonRow(null); setBulkRows(null); } }} onSubmit={async (horizon) => { await horizonMutation.mutateAsync({ rm_slugs: horizonRow ? [horizonRow.rm_slug] : bulkRows ? bulkRows.map(row => row.rm_slug) : selection.slugs, total_need_horizon: horizon }); }} />
            {needTarget && <NeedOverrideDialog row={needTarget.row} period={needTarget.period} open onOpenChange={(open) => { if (!open) setNeedTarget(null); }} onSubmit={async (quantity) => { await overrideMutation.mutateAsync({ rm_slug: needTarget.row.rm_slug, ...needTarget.period, quantity }); }} onReset={async () => { await resetMutation.mutateAsync({ rm_slug: needTarget.row.rm_slug, ...needTarget.period }); }} />}
            <OpenPoDialog target={openPoTarget} onOpenChange={(open) => !open && setOpenPoTarget(null)} />
        </div>
    );
}
