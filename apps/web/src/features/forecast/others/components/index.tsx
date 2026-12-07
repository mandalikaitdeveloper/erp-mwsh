import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { useActionForecastReport } from "@/features/forecast/use.forecast-report";
import { useMemo, useState } from "react";
import { useAuthQuery } from "@/features/auth/use.auth";
import { isForecastReportColumnId } from "@erp/shared/forecast/forecast-report";
import { useSalesHistoryView } from "@/features/forecast/use.sales-history-view";
import { salesHistoryCalculationLabel } from "@/features/forecast/sales-history-view";
import { Search, Printer, LockOpen, Info } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { Can } from "@/components/auth/can";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { useActionUnfinalizeForecastOthers, useForecastOthersQuery, useForecastOthersTableState } from "../use.others";
import { useGlobalSettings } from "@/features/forecast/settings/use.settings";
import { getForecastOthersColumns } from "./columns";
import { BaseForecastDialog, type BaseForecastTarget } from "./base-forecast-dialog";
import { ResetConfirmDialog } from "@/features/forecast/components/reset-confirm-dialog";
import { FinalizeOthersDialog } from "./finalize-others-dialog";
import { UnfinalizeForecastDialog } from "@/features/forecast/components/unfinalize-dialog";
import { BulkResetOthersConfirmDialog } from "./bulk-reset-confirm-dialog";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import type { ResponseForecastDTO, QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { ForecastCsvExportButton } from "@/features/forecast/components/csv-export-button";
import { PERMISSIONS } from "@/shared/permissions";

const STATUS_OPTIONS: Array<{
    label: string;
    value: NonNullable<QueryForecastDTO["status"]>;
}> = [
    { label: "Draft", value: "DRAFT" },
    { label: "Adjusted", value: "ADJUSTED" },
    { label: "Finalized", value: "FINALIZED" },
];

const OTHERS_HIDDEN_REPORT_COLUMN_IDS = ["safety_percentage", "safety_stock", "safety_stock_outlet", "safety_stock_warehouse"];

export function ForecastOthersList() {
    usePageTitle("Forecast Others");
    const { user } = useAuthQuery();
    const table = useForecastOthersTableState();
    const { data: forecasts, meta, isLoading, isError, refetch } = useForecastOthersQuery(table.queryParams);
    const { data: settings } = useGlobalSettings();
    const safetyWindowMonths = settings?.safety_window_months ?? 4;
    const [salesHistoryView, setSalesHistoryView] = useSalesHistoryView();
    const salesHistoryLabel = salesHistoryCalculationLabel({
        method: "OTHERS",
        salesHistoryMonths: settings?.sales_history_months,
        safetyWindowMonths,
        view: salesHistoryView,
    });

    const [baseTarget, setBaseTarget] = useState<BaseForecastTarget | null>(null);
    const [resetRow, setResetRow] = useState<ResponseForecastDTO | null>(null);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const [unfinalizeOpen, setUnfinalizeOpen] = useState(false);
    const unfinalize = useActionUnfinalizeForecastOthers();
    const [bulkResetOpen, setBulkResetOpen] = useState(false);
    const reportSelection = useTableReportSelection({ actor: user?.id ?? null, dataset: "forecast.others", query: table.queryParams });
    const { rowSelection, onRowSelectionChange: setRowSelection } = reportSelection;
    const report = useActionForecastReport(true);
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
    const selectedIds = reportSelection.selectedIds;
    const selectedRows = (forecasts ?? []).filter((row) => selectedIds.includes(row.fg_slug));


    const periods = useMemo(
        () => Array.from({ length: table.horizon }, (_, i) => {
            const d = new Date(table.start_year, table.start_month - 1 + i, 1);
            return { month: d.getMonth() + 1, year: d.getFullYear() };
        }),
        [table.horizon, table.start_month, table.start_year],
    );

    const columns = useMemo(
        () => getForecastOthersColumns({
            periods,
            salesHistoryView,
            salesHistoryLabel,
            onSalesHistoryViewChange: setSalesHistoryView,
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
            onEditBase: (row, period) => setBaseTarget({ row, month: period.month, year: period.year }),
            onResetRow: setResetRow,
        }),
        [periods, salesHistoryView, salesHistoryLabel, setSalesHistoryView, table.sortBy, table.sortOrder, table.onSort],
    );

    // Others have no safety stock, so a stale column choice cannot bring a safety column into a report (BR5).
    const reportColumnIds = (visibleColumnIds ?? columns.flatMap((column) => column.id ? [column.id] : []))
        .filter((id) => !OTHERS_HIDDEN_REPORT_COLUMN_IDS.includes(id))
        .filter(isForecastReportColumnId);
    // CSV and print show the Sales History months that the screen shows (the display filter).
    const reportQuery = { ...table.queryParams, sales_history_view: salesHistoryView };
    const reportOptions = (scope: "ALL" | "SELECTED", exportMode?: "PURE" | "DISPLAY") => ({ scope, query: reportQuery, columnIds: reportColumnIds, selectedIds: reportSelection.selectedIds, exportMode,
        preparedBy: user ? { fullName: [user.profile.first_name, user.profile.last_name].filter(Boolean).join(" "), position: user.position?.name ?? user.role, division: user.division?.name ?? "" } : undefined });



    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Forecast Others
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Forecast manual untuk Finish Good Others — tanpa engine otomatis.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <ForecastCsvExportButton params={{ ...reportQuery, export_columns: reportColumnIds.join(",") }} filenamePrefix="forecast-others" onReport={(mode) => report.exportCsv(reportOptions("ALL", mode))} isPending={report.isPending} />
                    <Button
                        size="sm"
                        variant="outline"
                        className="font-bold"
                        onClick={() => void report.printPdf(reportOptions("ALL"))}
                        disabled={!forecasts?.length}
                    >
                        <Printer className="h-4 w-4 mr-2" /> Print PDF
                    </Button>
                    <Can perm={PERMISSIONS.forecast.finalize}>
                        <Button size="sm" variant="outline" className="font-bold text-warning hover:bg-warning/10 border-warning/25" disabled={isLoading || meta?.period_finalized === true} onClick={() => setFinalizeOpen(true)}>
                            {meta?.period_finalized ? "Sudah Finalized" : "Finalize Periode"}
                        </Button>
                    </Can>
                    {<Can perm={PERMISSIONS.forecast.unfinalize}>
                        <Button size="sm" variant="outline" className="font-bold text-warning hover:bg-warning/10 border-warning/25" disabled={isLoading} onClick={() => setUnfinalizeOpen(true)}>
                            <LockOpen className="h-4 w-4 mr-2" /> Unfinalize Periode
                        </Button>
                    </Can>}
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-muted-foreground" aria-label="Jumlah terpilih">Terpilih: {reportSelection.selectedCount}</span>
                <GenericReportActions scope="SELECTED" selectedCount={reportSelection.selectedCount} isPending={report.isPending} onClear={reportSelection.clearSelection} onCsv={() => void report.exportCsv(reportOptions("SELECTED", "DISPLAY"))} onPrint={() => void report.printPdf(reportOptions("SELECTED"))} />
            </div>
            <Alert className="border-info/25 bg-info/10 text-info">
                <Info aria-hidden="true" />
                <AlertTitle>Angka input dikurangi Stok FG</AlertTitle>
                <AlertDescription>Angka yang Anda input adalah kebutuhan kotor. Sistem memakai Stok FG mulai bulan pertama. Net 0 berarti kebutuhan bulan itu sudah tertutup stok, bukan error.</AlertDescription>
            </Alert>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div role="group" aria-label="Filter Forecast Others" className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 lg:flex-row lg:items-end">
                        <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:items-end">
                            <InputGroup className="w-full bg-card sm:min-w-64 lg:w-72">
                                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                            <InputGroupInput aria-label="Cari Forecast Others" placeholder="Cari kode atau nama FG..." value={table.search} className="h-9 text-xs font-medium" onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            <div className="w-full sm:w-40">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                                <SelectFilter
                                    value={table.status}
                                    options={STATUS_OPTIONS}
                                    placeholder="Semua Status"
                                    onChange={(value) => table.setStatus(STATUS_OPTIONS.find((option) => option.value === value)?.value ?? null)}
                                    onReset={() => table.setStatus(undefined)}
                                />
                            </div>
                        </div>
                        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:ml-auto lg:w-auto">
                            <div className="w-full sm:w-auto">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Periode Mulai</Label>
                                <div className="flex">
                                    <Select value={String(table.start_month)} onValueChange={(v) => table.setStartPeriod(Number(v), table.start_year)}>
                                        <SelectTrigger className="h-9 w-full rounded-r-none bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>{FORECAST_MONTH_NAMES.map((name, i) => <SelectItem key={i + 1} value={String(i + 1)}>{name}</SelectItem>)}</SelectContent>
                                    </Select>
                                    <Select value={String(table.start_year)} onValueChange={(v) => table.setStartPeriod(table.start_month, Number(v))}>
                                        <SelectTrigger className="h-9 w-full rounded-l-none border-l-0 bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>{YEAR_OPTIONS.map((option) => <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>)}</SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="w-full sm:w-32">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon</Label>
                                <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                                    <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : isError ? (
                        <TableLoadError object="forecast others" onRetry={() => void refetch()} />
                    ) : !forecasts || forecasts.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-10">Tidak ada FG Others untuk periode ini.</p>
                    ) : (
                        <>
                        {selectedIds.length > 0 && (
                            <div className="mb-4 flex items-center p-3 bg-primary/5 border border-primary/20 rounded-md">
                                <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">{selectedIds.length} terpilih</span>
                                <Can perm={PERMISSIONS.forecast.adjust}>
                                    <Button variant="ghost" size="sm" className="ml-3 h-8 text-xs font-bold text-destructive hover:bg-destructive/10" onClick={() => setBulkResetOpen(true)}>Bulk Reset</Button>
                                </Can>
                            </div>
                        )}
                        <DataTable
                            tableId="forecast-others-table-v1"
                            onVisibleColumnIdsChange={setVisibleColumnIds}
                            columns={columns}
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

            <BaseForecastDialog target={baseTarget} onOpenChange={(open) => !open && setBaseTarget(null)} />
            <FinalizeOthersDialog open={finalizeOpen} onOpenChange={setFinalizeOpen} month={table.start_month} year={table.start_year} />
            <UnfinalizeForecastDialog
                open={unfinalizeOpen} onOpenChange={setUnfinalizeOpen}
                scopeLabel="Forecast Others" month={table.start_month} year={table.start_year}
                isPending={unfinalize.isPending}
                onConfirm={() => unfinalize.mutate({ month: table.start_month, year: table.start_year }, { onSuccess: () => setUnfinalizeOpen(false) })}
            />
            <ResetConfirmDialog
                open={!!resetRow}
                onOpenChange={(o) => !o && setResetRow(null)}
                fg_slug={resetRow?.fg_slug ?? ""}
                fg_name={resetRow?.fg_name ?? ""}
                month={table.start_month}
                year={table.start_year}
            />
            <BulkResetOthersConfirmDialog
                open={bulkResetOpen}
                onOpenChange={setBulkResetOpen}
                rows={selectedRows.map((row) => ({ fg_slug: row.fg_slug, fg_code: row.fg_code }))}
                month={table.start_month}
                year={table.start_year}
                onSuccess={() => setRowSelection({})}
            />
        </div>
    );
}
