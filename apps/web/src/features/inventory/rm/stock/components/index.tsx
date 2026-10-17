import { useMemo, useState, useCallback } from "react";
import { Search, FilterX } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import type { RMStockConditionDTO } from "@erp/shared";
import { useRMStockQuery, useRMStockTableState, useRMStockLocationOptions } from "../use.stock";
import { Link } from "@tanstack/react-router";
import { RMStockColumns } from "./table/columns";
import { RMStockAdjustDialog } from "./adjust-dialog";
import { RMStockFilterDialog } from "./stock-filter-dialog";
import { MonthPicker } from "@/components/ui/form/month-picker";

export function RMStockList() {
    usePageTitle("Stok RM");
    const table = useRMStockTableState();
    const { data, meta, isLoading, isFetching, isError, refetch } = useRMStockQuery(table.queryParams);
    const [adjustRm, setAdjustRm] = useState<{ slug: string; barcode: string | null } | null>(null);

    const { options: locationOptions, isLoading: locationsLoading } = useRMStockLocationOptions();

    const activeFilterCount = (table.location_slug ? 1 : 0) + (table.stock_condition ? 1 : 0);

    const onApplyFilter = useCallback(
        (filters: { location_slug?: string; stock_condition?: RMStockConditionDTO }) => {
            table.patch({
                location_slug: filters.location_slug || undefined,
                stock_condition: filters.stock_condition || undefined,
                page: 1,
            });
        },
        [table.patch],
    );

    const onResetFilter = useCallback(() => {
        table.patch({ location_slug: undefined, stock_condition: undefined, page: 1 });
    }, [table.patch]);

    const columns = useMemo(() => {
        const keys = new Map<string, string>();
        data.forEach((row) => row.locations.forEach((loc) => keys.set(loc.location_code, loc.location_name)));
        return RMStockColumns({
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
            onAdjust: setAdjustRm,
            locationKeys: Array.from(keys.entries()),
        });
    }, [table.sortBy, table.sortOrder, table.onSort, data]);

    const monthPickerValue = useMemo(() => {
        if (!table.queryParams.period_month) return undefined;
        const [y, m] = table.queryParams.period_month.split("-").map(Number);
        if (!y || !m) return undefined;
        return { month: m, year: y };
    }, [table.queryParams.period_month]);

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Stok RM
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Monitor stok Raw Material per lokasi.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" asChild className="font-bold border-border shadow-none">
                        <Link to="/inventory/rm/stock/summary" search={{ page: 1, take: 25, sortBy: "barcode", sortOrder: "asc" }}>
                            Lihat Summary
                        </Link>
                    </Button>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-muted/50 p-4 rounded-md border border-border">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-card">
                                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput placeholder="Cari RM barcode / nama..." value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            <MonthPicker
                                value={monthPickerValue}
                                onChange={(v) => table.setPeriodMonth(`${v.year}-${String(v.month).padStart(2, "0")}`)}
                                placeholder="Pilih bulan"
                                className="w-40"
                            />
                            <RMStockFilterDialog
                                location_slug={table.location_slug}
                                stock_condition={table.stock_condition}
                                activeCount={activeFilterCount}
                                locations={locationOptions}
                                locationsLoading={locationsLoading}
                                onApply={onApplyFilter}
                                onReset={onResetFilter}
                            />
                            {table.hasActiveFilters && (
                                <Button variant="ghost" size="sm" onClick={table.resetFilters}
                                    className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground">
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                            {meta?.total !== undefined && (
                                <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-foreground">{meta.total}</span> SKU
                                </span>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isError ? (
                        <div className="flex flex-col items-center justify-center p-8 text-center space-y-3">
                            <p className="text-sm font-medium text-destructive">
                                Gagal memuat data stok. Silakan coba lagi.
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
                            tableId="rm-stock-table"
                            columns={columns}
                            data={data}
                            page={Number(table.queryParams.page ?? 1)}
                            pageSize={Number(table.queryParams.take ?? 25)}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                        />
                    )}
                </CardContent>
            </Card>

            <RMStockAdjustDialog
                open={adjustRm !== null}
                onOpenChange={(open) => { if (!open) setAdjustRm(null); }}
                rmBarcode={adjustRm?.barcode ?? undefined}
                rmSlug={adjustRm?.slug}
            />
        </div>
    );
}
