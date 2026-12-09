import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { useActionIssuanceReport, buildIssuanceReportRequest } from "../use.issuance";
import { useMemo, useState } from "react";
import { Download, FilterX, Lock, Plus, Printer, Search } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SelectFilter } from "@/components/ui/form/select";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import {
    useRMIssuanceQuery,
    useRMIssuanceTableState,
    useActiveChannels,
} from "../use.issuance";
import { RMIssuanceColumns } from "./table/columns";
import { BulkSaveDialog } from "./form/bulk-save-dialog";
import { LockDialog } from "./form/lock-dialog";
import { RMIssuanceDisabled } from "@/features/auth/components/rm-issuance-disabled";
import { defaultFormPeriod, defaultListRange } from "@/features/inventory/issuance/issuance-period";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import type { ResponseRMIssuanceDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";

/** The list screen, or the info page while FG Forecast is active (BR4, AC12). The screen's queries run only when it renders. */
export function RMIssuanceList() {
    const enabled = useRmIssuanceEnabled();
    return enabled ? <RMIssuanceListScreen /> : <RMIssuanceDisabled title="Pengeluaran RM" />;
}

function RMIssuanceListScreen() {
    usePageTitle("Pengeluaran RM");
    const table = useRMIssuanceTableState();
    const { options: channelOptions } = useActiveChannels();
    const { data, meta, isLoading, isFetching, isError, refetch } = useRMIssuanceQuery(table.queryParams);
    const user = useAtomValue(currentUserAtom);
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: "issuance.rm.index", query: table.queryParams });
    const report = useActionIssuanceReport();
    const [columnIds, setColumnIds] = useState<string[] | undefined>();
    const snapshot = (scope: "ALL" | "SELECTED") => buildIssuanceReportRequest(table.queryParams, scope, selection.selectedIds, columnIds);

    const fallbackRange = useMemo(defaultListRange, []);
    const startValue = useMemo(
        () => ({
            year: table.queryParams.start_year ?? fallbackRange.start.year,
            month: table.queryParams.start_month ?? fallbackRange.start.month,
        }),
        [table.queryParams.start_year, table.queryParams.start_month, fallbackRange],
    );
    const endValue = useMemo(
        () => ({
            year: table.queryParams.end_year ?? fallbackRange.end.year,
            month: table.queryParams.end_month ?? fallbackRange.end.month,
        }),
        [table.queryParams.end_year, table.queryParams.end_month, fallbackRange],
    );

    const activePeriod = useMemo(
        () => defaultFormPeriod({ year: table.queryParams.end_year, month: table.queryParams.end_month }),
        [table.queryParams.end_year, table.queryParams.end_month],
    );

    const [bulkOpen, setBulkOpen] = useState(false);
    const [lockOpen, setLockOpen] = useState(false);
    const [presetSlug, setPresetSlug] = useState<string | undefined>();

    const allPeriods = useMemo(() => {
        const result: { year: number; month: number }[] = [];
        let cursor = startValue.year * 12 + startValue.month - 1;
        const end = endValue.year * 12 + endValue.month - 1;
        while (cursor <= end) {
            result.push({ year: Math.floor(cursor / 12), month: cursor % 12 + 1 });
            cursor++;
        }
        return result;
    }, [endValue.month, endValue.year, startValue.month, startValue.year]);

    const columns = useMemo(
        () =>
            RMIssuanceColumns({
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
                periods: allPeriods,
                onEdit: (row: ResponseRMIssuanceDTO) => {
                    setPresetSlug(row.rm_slug);
                    setBulkOpen(true);
                },
                onLock: (row: ResponseRMIssuanceDTO) => {
                    setPresetSlug(row.rm_slug);
                    setLockOpen(true);
                },
            }),
        [table.sortBy, table.sortOrder, table.onSort, allPeriods],
    );

    const isTableLoading = isLoading || isFetching;

    const onExport = () => void report.exportCsvSnapshot(() => snapshot("ALL"));
    const onPrint = () => void report.printPdfSnapshot(() => snapshot("ALL"));

        return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Pengeluaran RM
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Forecasting pengeluaran Raw Material per tipe channel.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        asChild
                        className="font-bold text-muted-foreground hover:bg-muted rounded-md"
                    >
                        <Link
                            to="/inventory/issuance/rm/rekap"
                            search={{
                                ...latestClosedPeriod(),
                                page: 1,
                                take: 25,
                                sortBy: "total_qty",
                                sortOrder: "desc",
                            }}
                        >
                            Rekap Pivot
                        </Link>
                    </Button>
                    <Can perm={PERMISSIONS.inventory.rmIssuanceImport}>
                        <Button
                            variant="ghost"
                            size="sm"
                            asChild
                            className="font-bold text-muted-foreground hover:bg-muted rounded-md"
                        >
                            <Link to={"/inventory/issuance/rm/import" as never}>Import CSV</Link>
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.inventory.rmIssuanceExport}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="font-bold"
                            onClick={onExport}
                            disabled={report.isPending}
                        >
                            <Download className="h-4 w-4 mr-1" /> {report.isPending ? "Mengekspor..." : "Export"}
                        </Button>
                    </Can>
                    <Button
                        variant="outline"
                        size="sm"
                        className="font-bold"
                        onClick={onPrint}
                        disabled={report.isPending}
                    >
                        <Printer className="h-4 w-4 mr-1" /> Print
                    </Button>
                    <Can perm={PERMISSIONS.inventory.rmIssuanceLock}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="font-bold text-warning hover:bg-warning/10 border-warning/25"
                            onClick={() => {
                                setPresetSlug(undefined);
                                setLockOpen(true);
                            }}
                        >
                            <Lock className="h-4 w-4 mr-1" /> Kunci
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.inventory.rmIssuanceWrite}>
                        <Button
                            size="sm"
                            className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            onClick={() => {
                                setPresetSlug(undefined);
                                setBulkOpen(true);
                            }}
                        >
                            <Plus className="h-4 w-4 mr-2" /> Catat
                        </Button>
                    </Can>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-3 p-4 md:p-6">
                    <div className="flex min-w-0 flex-col md:flex-row gap-3 md:items-center md:justify-between">
                        <InputGroup className="w-full min-w-0 md:w-72 bg-card">
                            <InputGroupAddon>
                                <Search className="h-4 w-4 text-muted-foreground" />
                            </InputGroupAddon>
                            <InputGroupInput
                                placeholder="Cari nama atau barcode..."
                                value={table.search}
                                className="h-9 text-xs font-medium"
                                onChange={(e) => table.setSearch(e.target.value)}
                            />
                        </InputGroup>
                        <div className="flex flex-wrap items-center gap-2">
                            <MonthPicker value={startValue} onChange={({ year, month }) => table.setStartPeriod(year, month)} placeholder="Dari Bulan" className="w-36" />
                            <span className="text-xs text-muted-foreground">s/d</span>
                            <MonthPicker value={endValue} onChange={({ year, month }) => table.setEndPeriod(year, month)} placeholder="Sampai Bulan" className="w-36" />
                            <SelectFilter
                                value={table.channel_code ?? ""}
                                onChange={(v) => table.setChannel(v ? String(v) : undefined)}
                                options={channelOptions}
                                placeholder="Semua Channel"
                                className="h-9 text-xs"
                            />
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className={cn("h-9", !table.hasActiveFilters && "invisible")}
                                        onClick={table.resetFilters}
                                        data-testid="reset-filter-btn"
                                        aria-label="Reset filter"
                                    >
                                        <FilterX className="h-4 w-4" />
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent side="top">Reset filter</TooltipContent>
                            </Tooltip>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isError ? (
                        <TableLoadError object="pengeluaran RM" onRetry={() => void refetch()} />
                    ) : isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            tableId="rm-issuance-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 10}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            onVisibleColumnIdsChange={setColumnIds}
                            enableMultiSelect
                            rowSelection={selection.rowSelection}
                            onRowSelectionChange={selection.onRowSelectionChange}
                            selectedCount={selection.selectedCount}
                            renderSelectedActions={() => <div className="flex items-center gap-2">
                                <Can perm={PERMISSIONS.inventory.rmIssuanceExport}><Button size="sm" variant="outline" disabled={report.isPending} onClick={() => void report.exportCsvSnapshot(() => snapshot("SELECTED"))}>CSV Terpilih</Button></Can>
                                <Button size="sm" variant="outline" disabled={report.isPending} onClick={() => void report.printPdfSnapshot(() => snapshot("SELECTED"))}>Cetak / PDF Terpilih</Button>
                                <Button size="sm" variant="ghost" disabled={report.isPending} onClick={selection.clearSelection}>Batal pilih</Button>
                            </div>}
                            getRowId={(row: ResponseRMIssuanceDTO) => row.rm_slug}
                            enableReorder={false}
                        />
                    )}
                </CardContent>
            </Card>

            <BulkSaveDialog
                open={bulkOpen}
                onOpenChange={setBulkOpen}
                presetRmSlug={presetSlug}
                defaultPeriod={activePeriod}
            />
            <LockDialog
                open={lockOpen}
                onOpenChange={setLockOpen}
                presetRmSlug={presetSlug}
                defaultPeriod={activePeriod}
                defaultChannelCode={table.channel_code}
            />
        </div>
    );
}
