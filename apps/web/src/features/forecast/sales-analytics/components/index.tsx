import { useMemo, useState, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import { SALES_ANALYTICS_TABS, type ResponseSalesAnalyticsDTO } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { PERMISSIONS } from "@/shared/permissions";
import { SALES_ANALYTICS_COPY, SALES_ANALYTICS_TAB_LABELS } from "../sales-analytics.labels";
import { useSalesAnalytics, useSalesAnalyticsChannels, useSalesAnalyticsSummary } from "../use.sales-analytics";
import { toPreparedBy, useActionSalesAnalyticsReport, type SalesAnalyticsReportOptions } from "../use.sales-analytics-report";
import { useSalesAnalyticsTableState } from "../use.sales-analytics-table-state";
import { salesAnalyticsColumns } from "./columns";
import { SalesAnalyticsEmpty } from "./empty-states";
import { FilterRow } from "./filter-row";
import { FilteredReportActions, SelectedReportAction } from "./report-actions";
import { SalesAnalyticsToolbar } from "./toolbar";
import { TotalCards } from "./total-cards";

const PAGE_LENGTH = [10, 25, 50, 100];

export function SalesAnalyticsPage() {
    usePageTitle(SALES_ANALYTICS_COPY.title);
    const table = useSalesAnalyticsTableState();
    const user = useAtomValue(currentUserAtom);
    const list = useSalesAnalytics(table.query);
    const summary = useSalesAnalyticsSummary(table.query);
    const channels = useSalesAnalyticsChannels();
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: "forecast.sales-analytics", query: table.selectionQuery });

    // The server resolves the default window (BR4). The URL holds a period only after the user picks one.
    const periods = useMemo(() => list.data?.periods ?? summary.data?.periods ?? [], [list.data, summary.data]);
    const start = table.start ?? periods[0];
    const end = table.end ?? periods.at(-1);

    const columns = useMemo(
        () => salesAnalyticsColumns({ tab: table.tab, periods, summary: summary.data?.summary, sortBy: table.sortBy, sortOrder: table.sortOrder, onSort: table.onSort }),
        [table.tab, periods, summary.data, table.sortBy, table.sortOrder, table.onSort],
    );

    const refresh = () => void Promise.all([list.refetch(), summary.refetch()]);
    const rows = list.data?.items ?? [];
    const total = list.data?.total;

    // The request is built at click time from the URL state. The filtered scope always sends ALL, also while rows are selected.
    const report = useActionSalesAnalyticsReport();
    const [columnIds, setColumnIds] = useState<string[] | undefined>();
    const reportOptions = (scope: "ALL" | "SELECTED"): SalesAnalyticsReportOptions => ({
        scope,
        query: table.query,
        columnIds,
        selectedIds: selection.selectedIds,
        preparedBy: toPreparedBy(user),
    });

    // Without forecast:read the "Aksi" menu would open empty, so the selection menu is left out.
    const canReport = usePermissions().has(PERMISSIONS.forecast.read);
    const renderToolbar = (columnSettings?: ReactNode) => (
        <SalesAnalyticsToolbar
            total={total}
            selectedCount={selection.selectedCount}
            columnSettings={columnSettings}
            selectionMenu={canReport ? (
                <SelectedReportAction
                    isPending={report.isPending}
                    onExport={() => void report.exportCsv(reportOptions("SELECTED"))}
                    onPrint={() => void report.printPdf(reportOptions("SELECTED"))}
                />
            ) : undefined}
            reports={(
                <FilteredReportActions
                    isPending={report.isPending}
                    onExport={() => void report.exportCsv(reportOptions("ALL"))}
                    onPrint={() => void report.printPdf(reportOptions("ALL"))}
                />
            )}
            isFetching={list.isFetching || summary.isFetching}
            onClearSelection={selection.clearSelection}
            onRefresh={refresh}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{SALES_ANALYTICS_COPY.title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{SALES_ANALYTICS_COPY.description}</p>
            </header>

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="gap-0 p-0">
                    <div role="group" aria-label="Kategori Sales Analytics" className="flex flex-wrap items-center gap-1 border-b border-border px-3 pt-2 sm:px-4">
                        {SALES_ANALYTICS_TABS.map((tab) => (
                            <Button
                                key={tab}
                                type="button"
                                variant="ghost"
                                aria-pressed={table.tab === tab}
                                className="h-10 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
                                onClick={() => table.setTab(tab)}
                            >
                                {SALES_ANALYTICS_TAB_LABELS[tab]}
                            </Button>
                        ))}
                    </div>
                    <FilterRow
                        search={table.search}
                        onSearchChange={table.setSearch}
                        start={start}
                        end={end}
                        onPeriodChange={table.setPeriod}
                        channels={channels.data ?? []}
                        channelCodes={table.channelCodes}
                        channelsLoading={channels.isLoading}
                        channelsError={channels.isError}
                        onChannelsRetry={() => void channels.refetch()}
                        onChannelsChange={table.setChannels}
                        hasActiveFilter={table.hasActiveFilter}
                        onReset={table.resetFilters}
                    />
                </CardHeader>

                {/* Separate cell borders so the sticky header paints its own dividers. */}
                <CardContent className="space-y-4 px-3 py-3 sm:px-4 sm:py-4 [&_table]:border-separate [&_table]:border-spacing-0 [&_thead]:border-b-0">
                    <TotalCards tab={table.tab} summary={summary.data} isLoading={summary.isLoading} isError={summary.isError} onRetry={() => void summary.refetch()} />
                    <ListBody
                        isLoading={list.isLoading}
                        isError={list.isError}
                        onRetry={() => void list.refetch()}
                        noPeriod={list.isSuccess && periods.length === 0}
                        isEmpty={list.isSuccess && rows.length === 0}
                        hasActiveFilter={table.hasActiveFilter}
                        onReset={table.resetFilters}
                    >
                        <DataTable
                            tableId="forecast-sales-analytics"
                            columns={columns}
                            data={rows}
                            page={table.page}
                            pageSize={table.take}
                            pageLength={PAGE_LENGTH}
                            total={total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            showFooter
                            enableMultiSelect
                            rowSelection={selection.rowSelection}
                            onRowSelectionChange={selection.onRowSelectionChange}
                            renderToolbar={renderToolbar}
                            onVisibleColumnIdsChange={setColumnIds}
                            getRowId={(row: ResponseSalesAnalyticsDTO) => row.fg_slug}
                        />
                    </ListBody>
                </CardContent>
            </Card>
        </div>
    );
}

interface ListBodyProps {
    isLoading: boolean;
    isError: boolean;
    noPeriod: boolean;
    isEmpty: boolean;
    hasActiveFilter: boolean;
    onRetry: () => void;
    onReset: () => void;
    children: ReactNode;
}

/** One state per case: loading, load failed, no period, empty, rows (FU04, DS-G06). */
function ListBody({ isLoading, isError, noPeriod, isEmpty, hasActiveFilter, onRetry, onReset, children }: ListBodyProps) {
    if (isLoading) return <TableSkeleton />;
    if (isError) {
        return (
            <Alert variant="destructive" className="rounded-md">
                <AlertTitle>{SALES_ANALYTICS_COPY.title}</AlertTitle>
                <AlertDescription>
                    <p>{SALES_ANALYTICS_COPY.loadFailed}</p>
                    <Button variant="outline" size="sm" onClick={onRetry}>{SALES_ANALYTICS_COPY.retry}</Button>
                </AlertDescription>
            </Alert>
        );
    }
    if (noPeriod) return <p className="py-8 text-center text-sm text-muted-foreground">{SALES_ANALYTICS_COPY.noPeriod}</p>;
    if (isEmpty) return <SalesAnalyticsEmpty hasActiveFilter={hasActiveFilter} onReset={onReset} />;
    return <>{children}</>;
}
