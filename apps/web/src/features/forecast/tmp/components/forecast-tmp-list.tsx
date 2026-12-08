import { canShowForecastModel } from "@erp/shared/forecast/model-label";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { useActionForecastReport } from "@/features/forecast/use.forecast-report";
import { useAuthQuery } from "@/features/auth/use.auth";
import { getForecastGroupColors } from "../../components/forecast-group-colors";
import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Search, Play, Lock, LockOpen, Printer } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { useActionUnfinalizeForecast, useForecastQuery } from "../../use.forecast";
import { useForecastTmpTableState } from "../use.forecast-tmp";
import { RunForecastDialog } from "../../components/run-dialog";
import { FinalizeForecastDialog } from "../../components/finalize-dialog";
import { UnfinalizeForecastDialog } from "../../components/unfinalize-dialog";
import { SafetyRatioDialog } from "../../components/safety-ratio-dialog";
import { BulkResetConfirmDialog } from "../../components/bulk-reset-confirm-dialog";
import { ResetConfirmDialog } from "../../components/reset-confirm-dialog";
import { getForecastColumns } from "../../components/columns";
import { ForecastPeriodsHeader } from "../../components/forecast-periods-header";
import { useActionForecastHorizon, useGlobalSettings } from "../../settings/use.settings";
import { useSalesHistoryView } from "../../use.sales-history-view";
import { salesHistoryCalculationLabel } from "../../sales-history-view";
import { useForecastGrowth } from "../../use.forecast-growth";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "../../components/period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { isForecastReportColumnId } from "@erp/shared/forecast/forecast-report";
import { ForecastCsvExportButton } from "../../components/csv-export-button";
import { ForecastFilterDialog } from "../../components/forecast-filter-dialog";

const STATUS_OPTIONS = [
    { label: "Draft", value: "DRAFT" },
    { label: "Adjusted", value: "ADJUSTED" },
    { label: "Finalized", value: "FINALIZED" },
];

// Dialog open/target state for ForecastList — extracted so the component
// itself only holds `rowSelection`, keeping it under the useState hygiene
// threshold. Not a feature-wide hook (not READ/WRITE/ACTION/TableState);
// purely local UI orchestration for this one component's dialogs.
function useForecastDialogs() {
    const [runOpen, setRunOpen] = useState(false);
    const [runRow, setRunRow] = useState<ResponseForecastDTO | null>(null);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const [unfinalizeOpen, setUnfinalizeOpen] = useState(false);
    const [safetyRatioRow, setSafetyRatioRow] = useState<ResponseForecastDTO | null>(null);
    const [resetRow, setResetRow] = useState<ResponseForecastDTO | null>(null);
    const [bulkResetOpen, setBulkResetOpen] = useState(false);

    return {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        unfinalizeOpen, setUnfinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
    };
}

/** Temporary copy of ForecastList: every number leaves out Safety Stock Toko and Gudang (docs/plans/2026-12-08-forecast-fg-tmp.md). */
export function ForecastTmpList() {
    usePageTitle("Forecast FG (Sementara)");
    const { user } = useAuthQuery();
    const { data: setting } = useGlobalSettings();
    // One horizon for every viewer; holders of `forecast:horizon-settings` change it in place.
    const table = useForecastTmpTableState(setting?.fg_horizon_months);
    const canManageHorizon = usePermissions().has(PERMISSIONS.forecast.horizonSettings);
    const horizonSetting = useActionForecastHorizon();
    const { data: forecasts, meta, isLoading, isError, refetch } = useForecastQuery(table.queryParams);
    const {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        unfinalizeOpen, setUnfinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
    } = useForecastDialogs();
    const unfinalize = useActionUnfinalizeForecast();
    const reportSelection = useTableReportSelection({ actor: user?.id ?? null, dataset: "forecast.fg", query: table.queryParams });
    const { rowSelection, onRowSelectionChange: setRowSelection } = reportSelection;
    const report = useActionForecastReport(false);
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
    const selectedIds = reportSelection.selectedIds;
    const selectedRows = (forecasts ?? []).filter((r) => selectedIds.includes(r.fg_slug));
    const fgForecastActive = setting?.fg_forecast_active ?? true; // default to aktif while loading
    const groupColors = useMemo(() => getForecastGroupColors(forecasts ?? []), [forecasts]);
    const safetyWindowMonths = setting?.safety_window_months;
    const [salesHistoryView, setSalesHistoryView] = useSalesHistoryView();
    const salesHistoryLabel = salesHistoryCalculationLabel({
        method: fgForecastActive ? setting?.forecast_method : "MODEL",
        salesHistoryMonths: setting?.sales_history_months,
        safetyWindowMonths,
        view: salesHistoryView,
    });



    const periods = useMemo(
        () =>
            Array.from({ length: table.horizon }, (_, i) => {
                const d = new Date(table.start_year, table.start_month - 1 + i, 1);
                return { month: d.getMonth() + 1, year: d.getFullYear() };
            }),
        [table.horizon, table.start_month, table.start_year],
    );

    const showModel = !table.queryParams.is_others && canShowForecastModel(setting);
    const showGrowth = fgForecastActive && setting?.forecast_method === "PERCENTAGE";
    const growth = useForecastGrowth(periods, showGrowth);

    const columns = useMemo(
        () =>
            getForecastColumns({
                periods,
                fgForecastActive,
                onEditSafetyRatio: setSafetyRatioRow,
                onRunRow: (row) => { setRunRow(row); setRunOpen(true); },
                onResetRow: setResetRow,
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
                salesHistoryView,
                salesHistoryLabel,
                onSalesHistoryViewChange: setSalesHistoryView,
                safetyWindowMonths,
                groupColors,
                showModel,
                showGrowth,
                showPercentages: showGrowth,
                growthByPeriod: growth.growthByPeriod,
                growthLoading: growth.isLoading,
            }).map((column): ColumnDef<ResponseForecastDTO> => column.id === "forecast-values"
                // This view reads no Toko and no Gudang, so the header drops their legend.
                ? { id: column.id, cell: column.cell, meta: { label: "Forecast" }, header: () => showGrowth
                    ? <ForecastPeriodsHeader periods={periods} growthByPeriod={growth.growthByPeriod} loading={growth.isLoading} safetyWindowMonths={safetyWindowMonths} showSafetyLegend={false} />
                    : <span className="text-[9px] uppercase">Forecast</span> }
                : column),
        [periods, safetyWindowMonths, groupColors, fgForecastActive, table.sortBy, table.sortOrder, table.onSort, salesHistoryView, salesHistoryLabel, setSalesHistoryView, showModel, showGrowth, growth.growthByPeriod, growth.isLoading],
    );
    const chosenColumnIds = visibleColumnIds ?? columns.flatMap((column) => column.id ? [column.id] : []);
    // This view reads no Toko and no Gudang, so the report never shows their columns.
    const methodColumnIds = chosenColumnIds.filter((id) => id !== "safety_stock_outlet" && id !== "safety_stock_warehouse");
    const reportColumnIds = [...new Set(methodColumnIds.concat("current_stock"))]
        .filter(isForecastReportColumnId);
    // The report columns depend on the method: wait for the Settings instead of guessing one.
    const reportBlocked = report.isPending || setting === undefined;
    // CSV and print show the Sales History months that the screen shows (the display filter).
    const reportQuery = { ...table.queryParams, sales_history_view: salesHistoryView };
    const reportOptions = (scope: "ALL" | "SELECTED", exportMode?: "PURE" | "DISPLAY") => ({ scope, query: reportQuery, columnIds: reportColumnIds, selectedIds: reportSelection.selectedIds, exportMode,
        preparedBy: user ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" } : undefined });


    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Forecast FG (Sementara)
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Forecast FG tanpa Safety Stock Toko dan Gudang.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <ForecastCsvExportButton params={{ ...reportQuery, export_columns: reportColumnIds.join(",") }} filenamePrefix="forecast-fg-sementara" onReport={(mode) => report.exportCsv(reportOptions("ALL", mode))} isPending={reportBlocked} />
                    <Button size="sm" variant="outline" className="font-bold" disabled={reportBlocked} onClick={() => void report.printPdf(reportOptions("ALL"))}>
                        <Printer className="h-4 w-4 mr-2" /> Print PDF
                    </Button>
                    {fgForecastActive && <Can perm={PERMISSIONS.forecast.finalize}>
                        <Button size="sm" variant="outline" className="font-bold text-warning hover:bg-warning/10 border-warning/25" disabled={isLoading || meta?.period_finalized === true} onClick={() => setFinalizeOpen(true)}>
                            <Lock className="h-4 w-4 mr-2" /> {meta?.period_finalized ? "Sudah Finalized" : "Finalize Periode"}
                        </Button>
                    </Can>}
                    {fgForecastActive && <Can perm={PERMISSIONS.forecast.unfinalize}>
                        <Button size="sm" variant="outline" className="font-bold text-warning hover:bg-warning/10 border-warning/25" disabled={isLoading} onClick={() => setUnfinalizeOpen(true)}>
                            <LockOpen className="h-4 w-4 mr-2" /> Unfinalize Periode
                        </Button>
                    </Can>}
                    {fgForecastActive && <Can perm={PERMISSIONS.forecast.run}>
                        <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" onClick={() => { setRunRow(null); setRunOpen(true); }}>
                            <Play className="h-4 w-4 mr-2" /> Run Forecast
                        </Button>
                    </Can>}
                </div>
            </div>

            {showGrowth && growth.isError && (
                <Alert>
                    <AlertDescription>Growth bulanan belum dapat dimuat.</AlertDescription>
                </Alert>
            )}

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div
                        role="group"
                        aria-label="Filter Forecast"
                        className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 lg:flex-row lg:items-end"
                    >
                        <div role="group" aria-label="Filter Data" className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:items-end">
                            <InputGroup className="w-full bg-card sm:min-w-64 lg:w-72">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-muted-foreground" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    aria-label="Cari Forecast"
                                    placeholder="Cari kode atau nama FG..."
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>
                            {fgForecastActive && (
                                <div className="w-full sm:w-40">
                                    <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                                    <SelectFilter
                                        value={table.status}
                                        options={STATUS_OPTIONS}
                                        placeholder="Semua Status"
                                        onChange={(value) => table.setStatus(value as ResponseForecastDTO["monthly_data"][number]["status"])}
                                        onReset={() => table.setStatus(undefined)}
                                    />
                                </div>
                            )}
                            <ForecastFilterDialog values={table.filters} onApply={table.setFilters} onReset={table.resetFilters} />
                        </div>

                        <div
                            role="group"
                            aria-label="Periode dan Horizon"
                            className="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:ml-auto lg:w-auto"
                        >
                            <div className="w-full sm:w-auto">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Periode Mulai</Label>
                                <div className="flex">
                                    <Select value={String(table.start_month)} onValueChange={(v) => table.setStartPeriod(Number(v), table.start_year)}>
                                        <SelectTrigger className="h-9 w-full rounded-r-none bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {FORECAST_MONTH_NAMES.map((name, i) => (
                                                <SelectItem key={i + 1} value={String(i + 1)}>{name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Select value={String(table.start_year)} onValueChange={(v) => table.setStartPeriod(table.start_month, Number(v))}>
                                        <SelectTrigger className="h-9 w-full rounded-l-none border-l-0 bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {YEAR_OPTIONS.map((option) => (
                                                <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            {fgForecastActive && (
                                <div className="w-full sm:w-32">
                                    <Label htmlFor="forecast-fg-horizon" className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon</Label>
                                    <Select
                                        // A URL horizon gets a value no item has, so a holder can pick that same month
                                        // count to save it and drop the override (BR23; Radix fires only on change).
                                        value={table.hasUrlHorizon ? `url-${table.horizon}` : String(table.horizon)}
                                        disabled={!canManageHorizon || horizonSetting.isPending}
                                        onValueChange={(v) => { if (canManageHorizon && !horizonSetting.isPending) horizonSetting.mutate({ fg_horizon_months: Number(v) }, { onSuccess: table.clearHorizon }); }}
                                    >
                                        <SelectTrigger id="forecast-fg-horizon" aria-label="Horizon Forecast FG" className="h-9 w-full bg-card text-xs font-bold"><SelectValue>{table.horizon} Bulan</SelectValue></SelectTrigger>
                                        <SelectContent>
                                            {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                                                <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : isError ? (
                        <TableLoadError object="forecast FG" onRetry={() => void refetch()} />
                    ) : !forecasts || forecasts.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-10">Tidak ada data forecast untuk periode ini.</p>
                    ) : (
                        <>
                            {!fgForecastActive && (
                                <Alert variant="default" className="mb-4">
                                    <AlertTitle>FG Forecast Nonaktif</AlertTitle>
                                    <AlertDescription>
                                        Hanya Kode, Nama FG, dan Sales History yang ditampilkan.
                                        Data forecast, safety stock, dan need produce tidak dihitung ulang.
                                    </AlertDescription>
                                </Alert>
                            )}
                            {selectedIds.length > 0 && (
                                <div aria-label="Aksi FG terpilih" className="flex flex-wrap items-center gap-3 p-3 mb-4 bg-primary/5 border border-primary/20 rounded-md">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">
                                            {selectedIds.length} terpilih
                                        </span>
                                        <GenericReportActions scope="SELECTED" selectedCount={reportSelection.selectedCount} isPending={report.isPending} onClear={reportSelection.clearSelection} onCsv={() => void report.exportCsv(reportOptions("SELECTED", "DISPLAY"))} onPrint={() => void report.printPdf(reportOptions("SELECTED"))} />
                                        {fgForecastActive && <Can perm={PERMISSIONS.forecast.adjust}>
                                            <Button
                                                variant="ghost" size="sm"
                                                disabled={selectedRows.length === 0}
                                                className="h-8 text-xs font-bold text-destructive hover:bg-destructive/10"
                                                onClick={() => setBulkResetOpen(true)}
                                            >
                                                Bulk Reset
                                            </Button>
                                        </Can>}
                                    </div>
                                </div>
                            )}
                            <DataTable
                                key={showGrowth ? "percentage" : "model"}
                                tableId={showGrowth ? "forecast-tmp-percentage-table" : "forecast-tmp-table"}
                                columns={columns}
                                onVisibleColumnIdsChange={setVisibleColumnIds}
                                data={forecasts}
                                page={table.queryParams.page ?? 1}
                                pageSize={table.queryParams.take ?? 25}
                                total={meta?.total ?? 0}
                                onPageChange={table.setPage}
                                onPageSizeChange={table.setPageSize}
                                getRowId={(row: ResponseForecastDTO) => row.fg_slug}
                                enableMultiSelect
                                rowSelection={rowSelection}
                                onRowSelectionChange={setRowSelection}
                                selectedCount={reportSelection.selectedCount}
                            />
                        </>
                    )}
                </CardContent>
            </Card>

            <RunForecastDialog
                open={runOpen} onOpenChange={setRunOpen}
                                fg_slug={runRow?.fg_slug} fg_name={runRow?.fg_name}
                horizon={table.horizon} onRunCompleted={table.applyRunView}
            />
            <UnfinalizeForecastDialog
                open={unfinalizeOpen} onOpenChange={setUnfinalizeOpen}
                scopeLabel="Forecast FG" month={table.start_month} year={table.start_year}
                isPending={unfinalize.isPending}
                onConfirm={() => unfinalize.mutate({ month: table.start_month, year: table.start_year }, { onSuccess: () => setUnfinalizeOpen(false) })}
            />
            <FinalizeForecastDialog
                open={finalizeOpen} onOpenChange={setFinalizeOpen}
                defaultMonth={table.start_month} defaultYear={table.start_year}
            />
            <SafetyRatioDialog
                open={!!safetyRatioRow} onOpenChange={(o) => !o && setSafetyRatioRow(null)}
                row={safetyRatioRow} month={table.start_month} year={table.start_year}
            />
            <ResetConfirmDialog
                open={!!resetRow} onOpenChange={(o) => !o && setResetRow(null)}
                                fg_slug={resetRow?.fg_slug ?? ""} fg_name={resetRow?.fg_name ?? ""}
                month={table.start_month} year={table.start_year}
            />
            <BulkResetConfirmDialog
                open={bulkResetOpen} onOpenChange={setBulkResetOpen}
                                rows={selectedRows.map((r) => ({ fg_slug: r.fg_slug, fg_code: r.fg_code }))}
                month={table.start_month} year={table.start_year}
                onSuccess={() => setRowSelection({})}
            />
        </div>
    );
}
