// apps/web/src/features/forecast/rm/components/index.tsx
import { useEffect, useMemo, useState } from "react";
import { Search, Play, Lock, Download, Printer, FilterX } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { getSelectedIds } from "@/components/ui/table/export";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { RowSelectionState } from "@tanstack/react-table";
import { useForecastRmQuery, useForecastRmTableState } from "../use.rm";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { RunForecastRmDialog } from "./run-dialog";
import { FinalizeForecastRmDialog } from "./finalize-dialog";
import { SafetyRatioDialog } from "./safety-ratio-dialog";
import { BulkResetConfirmDialog } from "./bulk-reset-confirm-dialog";
import { ResetConfirmDialog } from "./reset-confirm-dialog";
import { WorkOrderDialog } from "./work-order-dialog";
import { OpenPoDialog, type OpenPoTarget } from "./open-po-dialog";
import { deriveOpenPoPeriods } from "./open-po-columns";
import { getForecastRmColumns } from "./columns";
import { getRmRecommendationColumns } from "./recommendation-columns";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { useAuthQuery } from "@/features/auth/use.auth";
import { usePermissions } from "@/features/auth/use.permissions";
import { useActionRmPlanningHorizon, useActionRmPlanningReset, useActionRmPlanningVisibility, useFormRmPlanningOverride } from "../use.planning";
import { planningSelectionKey, selectPlanningRows } from "../planning-state";
import { useActionRmPlanningReport } from "../use.planning-report";
import { visibleRmPlanningColumns } from "../planning-report";
import { PlanningToolbar } from "./planning-toolbar";
import { NeedOverrideDialog } from "./need-override-dialog";
import { BulkHorizonDialog } from "./bulk-horizon-dialog";

const STATUS_OPTIONS = [
    { label: "Draft", value: "DRAFT" },
    { label: "Adjusted", value: "ADJUSTED" },
    { label: "Finalized", value: "FINALIZED" },
];

function useForecastRmDialogs() {
    const [runOpen, setRunOpen] = useState(false);
    const [runRow, setRunRow] = useState<ResponseForecastRmDTO | null>(null);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const [safetyRatioRow, setSafetyRatioRow] = useState<ResponseForecastRmDTO | null>(null);
    const [resetRow, setResetRow] = useState<ResponseForecastRmDTO | null>(null);
    const [bulkResetOpen, setBulkResetOpen] = useState(false);
    const [workOrderRow, setWorkOrderRow] = useState<ResponseForecastRmDTO | null>(null);

    return {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
        workOrderRow, setWorkOrderRow,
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
    const [horizonOpen, setHorizonOpen] = useState(false);
    const [horizonRow, setHorizonRow] = useState<ResponseForecastRmDTO | null>(null);
    const [needTarget, setNeedTarget] = useState<{ row: ResponseForecastRmDTO; period: { month: number; year: number } } | null>(null);
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
    const { data: forecasts, meta, isLoading, isError } = useForecastRmQuery(table.queryParams);
    const { data: settings } = useGlobalSettings();
    const fgForecastActive = settings?.fg_forecast_active ?? true;
    const safetyWindowMonths = settings?.safety_window_months ?? 4;
    const salesHistoryMonths = settings?.sales_history_months ?? 3;
    const {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
        workOrderRow, setWorkOrderRow,
    } = useForecastRmDialogs();
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [openPoTarget, setOpenPoTarget] = useState<OpenPoTarget | null>(null);
    const selectedIds = getSelectedIds(rowSelection);
    const selectedRows = (forecasts ?? []).filter((r) => selectedIds.includes(r.rm_slug));

    const selection = selectPlanningRows(forecasts ?? [], rowSelection);
    const selectionKey = planningSelectionKey(table.queryParams, fgForecastActive);
    useEffect(() => {
        setRowSelection({}); setNeedTarget(null); setHorizonOpen(false); setHorizonRow(null);
        setOpenPoTarget(null); setWorkOrderRow(null); setSafetyRatioRow(null);
        setResetRow(null); setBulkResetOpen(false); setRunOpen(false); setRunRow(null); setFinalizeOpen(false);
    }, [selectionKey]);
    const changeVisibility = (hidden: boolean) => {
        const slugs = hidden ? selection.hideSlugs : selection.unhideSlugs;
        if (!canAdjust || !slugs.length || slugs.length > 500 || visibilityMutation.isPending) return;
        visibilityMutation.mutate({ rm_slugs: slugs, month: table.start_month, year: table.start_year, hidden }, { onSuccess: () => setRowSelection({}) });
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
          return table.group ? getRmRecommendationColumns({ ...options, onEditHorizon: (row) => { setHorizonRow(row); setHorizonOpen(true); } }) : getForecastRmColumns(options);
        },
        [periods, openPoPeriods, table.group, table.sortBy, table.sortOrder, table.onSort, fgForecastActive, safetyWindowMonths, salesHistoryMonths],
    );

    const reportColumnIds = visibleRmPlanningColumns(visibleColumnIds ?? columns.flatMap((column) => column.id ? [column.id] : []));
    const reportOptions = {
        query: table.queryParams, columnIds: reportColumnIds, selectedSlugs: selection.slugs,
        preparedBy: user ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" } : undefined,
    };
    return (
        <div className="flex w-full flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{table.group ? `Rekomendasi ${table.group === "FP_IMPORT" ? "FP Import" : table.group === "FP_LOCAL" ? "FP Local" : "FFO"}` : "Master RM"}</h1>
                <p className="text-sm text-muted-foreground">{table.group ? (fgForecastActive ? "Kebutuhan bahan dari Forecast FG dan resep, Safety Stock, stok, serta Open PO." : "Forecast bahan baku dari Sales, Safety Stock, stok, serta Open PO.") : "Forecast bahan baku dari Sales, Safety Stock, dan stok."}</p>
            </div>

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="gap-4 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-foreground">{table.visibility === "HIDDEN" ? "Work Order tersembunyi" : "Daftar bahan baku"} <span className="font-normal text-muted-foreground">({meta?.total ?? 0} RM)</span></p>
                        <Button size="sm" variant="ghost" onClick={() => table.setVisibility(table.visibility === "HIDDEN" ? "VISIBLE" : "HIDDEN")}>{table.visibility === "HIDDEN" ? "Kembali ke rekomendasi" : "Lihat WO tersembunyi"}</Button>
                    </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                            <Button size="sm" variant="outline" className="font-bold shadow-none" disabled={report.isPending || isLoading || isError || !forecasts?.length || !visibleColumnIds} onClick={() => void report.exportCsv(reportOptions)}>
                                <Download className="h-4 w-4 mr-2" /> CSV
                            </Button>
                            <Button size="sm" variant="outline" className="font-bold shadow-none" disabled={report.isPending || isLoading || isError || !forecasts?.length || !visibleColumnIds} onClick={() => void report.printPdf(reportOptions)}>
                                <Printer className="h-4 w-4 mr-2" /> Print PDF
                            </Button>
                            <Can perm={PERMISSIONS.forecastRm.finalize}>
                                <Button size="sm" variant="outline" className="font-bold shadow-none text-warning hover:bg-warning/10 border-warning/25" onClick={() => setFinalizeOpen(true)}>
                                    <Lock className="h-4 w-4 mr-2" /> Finalize Periode
                                </Button>
                            </Can>
                            {!fgForecastActive && <Can perm={PERMISSIONS.forecastRm.run}>
                                <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" onClick={() => { setRunRow(null); setRunOpen(true); }}>
                                    <Play className="h-4 w-4 mr-2" /> Run Forecast
                                </Button>
                            </Can>}
                        </div>
                    <div role="group" aria-label="Filter Forecast RM" className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
                        <div className="grid min-w-0 flex-1 grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,2fr)_minmax(8rem,1fr)_minmax(12rem,1.5fr)_minmax(8rem,1fr)_minmax(8rem,1fr)]">
                            <InputGroup className="w-full bg-card">
                                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput aria-label="Cari Forecast RM" placeholder="Cari kode atau nama RM..." value={table.search} className="h-9 text-xs font-medium" onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            <div className="w-full">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                                <SelectFilter value={table.status} options={STATUS_OPTIONS} placeholder="Semua Status" onChange={(value) => table.setStatus(value as ResponseForecastRmDTO["monthly_data"][number]["status"])} onReset={() => table.setStatus(undefined)} />
                            </div>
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
                            <div className="w-full">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon kebutuhan</Label>
                                <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                                    <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            {table.group && <div className="w-full">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon Open PO</Label>
                                <Select value={String(table.po_months)} onValueChange={(v) => table.setPoMonths(Number(v))}>
                                    <SelectTrigger aria-label="Horizon Open PO" className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <SelectItem key={m} value={String(m)}>{m} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>}
                            {(table.visibility !== "VISIBLE" || table.status || table.search) && (
                                <Button variant="ghost" size="sm" onClick={table.resetFilters} className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground">
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                        </div>


                    </div>
                </CardHeader>
                <CardContent className="p-4 md:p-6 border-t border-border space-y-3">
                    <PlanningToolbar planningActions={Boolean(table.group)} selectedCount={selection.slugs.length} hideCount={selection.hideSlugs.length} unhideCount={selection.unhideSlugs.length} onHorizon={() => setHorizonOpen(true)} onVisibility={changeVisibility} onClear={() => setRowSelection({})} onReset={!fgForecastActive ? () => setBulkResetOpen(true) : undefined} isPending={visibilityMutation.isPending || horizonMutation.isPending} />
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
                            {table.group && <p className="text-[10px] text-muted-foreground">Needs Buy: latar abu = dalam horizon · * = override manual · angka merah = kebutuhan kumulatif melebihi Net Stock. Klik Total Need untuk mengatur horizon RM.</p>}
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
                            />
                        </>
                    )}
                </CardContent>
            </Card>

            {!fgForecastActive && <RunForecastRmDialog open={runOpen} onOpenChange={setRunOpen} rm_slug={runRow?.rm_slug} rm_name={runRow?.rm_name} />}
            <FinalizeForecastRmDialog open={finalizeOpen} onOpenChange={setFinalizeOpen} defaultMonth={table.start_month} defaultYear={table.start_year} />
            <SafetyRatioDialog open={!!safetyRatioRow} onOpenChange={(o) => !o && setSafetyRatioRow(null)} row={safetyRatioRow} month={table.start_month} year={table.start_year} />
            <ResetConfirmDialog open={!!resetRow} onOpenChange={(o) => !o && setResetRow(null)} rm_slug={resetRow?.rm_slug ?? ""} rm_name={resetRow?.rm_name ?? ""} month={table.start_month} year={table.start_year} />
            {!fgForecastActive && <BulkResetConfirmDialog open={bulkResetOpen} onOpenChange={setBulkResetOpen} rows={selectedRows.map((r) => ({ rm_slug: r.rm_slug, rm_code: r.rm_code }))} month={table.start_month} year={table.start_year} onSuccess={() => setRowSelection({})} />}
            <WorkOrderDialog row={workOrderRow} month={table.start_month} year={table.start_year} onOpenChange={(open) => !open && setWorkOrderRow(null)} />
            <BulkHorizonDialog rmSlugs={horizonRow ? [horizonRow.rm_slug] : selection.slugs} materialName={horizonRow?.rm_name} startPeriod={{ month: table.start_month, year: table.start_year }} initialHorizon={horizonRow?.planning?.effective_horizon ?? table.horizon} open={horizonOpen} onOpenChange={(open) => { setHorizonOpen(open); if (!open) setHorizonRow(null); }} onSubmit={async (horizon) => { await horizonMutation.mutateAsync({ rm_slugs: horizonRow ? [horizonRow.rm_slug] : selection.slugs, total_need_horizon: horizon }); }} />
            {needTarget && <NeedOverrideDialog row={needTarget.row} period={needTarget.period} open onOpenChange={(open) => { if (!open) setNeedTarget(null); }} onSubmit={async (quantity) => { await overrideMutation.mutateAsync({ rm_slug: needTarget.row.rm_slug, ...needTarget.period, quantity }); }} onReset={async () => { await resetMutation.mutateAsync({ rm_slug: needTarget.row.rm_slug, ...needTarget.period }); }} />}
            <OpenPoDialog target={openPoTarget} onOpenChange={(open) => !open && setOpenPoTarget(null)} />
        </div>
    );
}
