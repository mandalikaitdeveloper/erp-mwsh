import { useMemo } from "react";
import { Search, FilterX } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useRMStockSummaryQuery, useRMStockSummaryTableState } from "../use.stock";
import { RMStockSummaryColumns } from "./summary-table/columns";
import { MonthRangePicker } from "@/components/ui/form/month-range-picker";

export function RMStockSummaryPage() {
    usePageTitle("Summary Stok RM");
    const table = useRMStockSummaryTableState();
    const { data, meta, isLoading, isFetching, isError, refetch } = useRMStockSummaryQuery(table.queryParams);
    const dataMonths = data[0]?.months;
    const columns = useMemo(
        () => RMStockSummaryColumns(dataMonths),
        [dataMonths],
    );
    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Summary Stok RM
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Total qty per bulan, lintas semua lokasi.
                </p>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-muted/50 p-4 rounded-md border border-border">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-card">
                                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput placeholder="Cari RM barcode / nama..." value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            <MonthRangePicker
                                from={table.period_month}
                                to={table.period_month_to}
                                onChange={table.setPeriodMonthRange}
                            />
                            {table.hasActiveFilters && (
                                <Button variant="ghost" size="sm" onClick={table.resetFilters}
                                    className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground">
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                        </div>
                        {meta?.total !== undefined && (
                            <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap shrink-0">
                                <span className="font-bold text-foreground">{meta.total}</span> SKU
                            </span>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isError ? (
                        <div className="flex flex-col items-center justify-center p-8 text-center space-y-3">
                            <p className="text-sm font-medium text-destructive">
                                Gagal memuat data summary stok. Silakan coba lagi.
                            </p>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void refetch()}
                                className="font-bold border-border shadow-none"
                            >
                                Coba Lagi
                            </Button>
                        </div>
                    ) : isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            tableId="rm-stock-summary-table"
                            columns={columns}
                            data={data}
                            page={Number(table.queryParams.page ?? 1)}
                            pageSize={Number(table.queryParams.take ?? 25)}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            enableReorder={false}
                        />
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
