import { useMemo, useState, useCallback } from "react";
import { Search, FilterX } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useFGStockQuery, useFGStockTableState, useFGStockSummary, useFGStockLocationOptions } from "../use.stock";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { FGStockColumns } from "./table/columns";
import { FGStockAdjustDialog } from "./adjust-dialog";
import { FGStockFilterDialog } from "./stock-filter-dialog";

function last7MonthOptions(): { value: string; label: string }[] {
    const now = new Date();
    const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        return { value, label: `${names[d.getMonth()]} ${d.getFullYear()}` };
    });
}

export function FGStockList() {
    usePageTitle("Stok FG");
    const table = useFGStockTableState();
    const { data, meta, isLoading, isFetching } = useFGStockQuery(table.queryParams);
    const [adjustFg, setAdjustFg] = useState<{ slug: string; name: string } | null>(null);

    const { options: locationOptions, isLoading: locationsLoading } = useFGStockLocationOptions();

    const activeFilterCount = table.location_slug ? 1 : 0;

    const onApplyFilter = useCallback(
        (filters: { location_slug?: string }) => {
            table.patch({ location_slug: filters.location_slug || undefined, page: 1 });
        },
        [table.patch],
    );

    const onResetFilter = useCallback(() => {
        table.patch({ location_slug: undefined, page: 1 });
    }, [table.patch]);

    const columns = useMemo(
        () => FGStockColumns({ sortBy: table.sortBy, sortOrder: table.sortOrder, onSort: table.onSort, onAdjust: setAdjustFg }),
        [table.sortBy, table.sortOrder, table.onSort],
    );
    const monthOptions = useMemo(() => last7MonthOptions(), []);

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Stok FG
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Monitor stok Finish Goods per lokasi.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" asChild className="font-bold border-border shadow-none">
                        <Link to="/inventory/fg/stock/summary" search={{ page: 1, take: 25, sortBy: "code", sortOrder: "asc" }}>
                            Lihat Summary
                        </Link>
                    </Button>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-slate-50/50 p-4 rounded-md border border-slate-100">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-white">
                                <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                                <InputGroupInput placeholder="Cari FG code / nama..." value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            <Select value={table.queryParams.period_month ?? monthOptions[0]!.value} onValueChange={(v) => table.setPeriodMonth(v)}>
                                <SelectTrigger className="h-9 w-40 text-xs font-medium bg-white">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {monthOptions.map((m) => (
                                        <SelectItem key={m.value} value={m.value} className="text-xs">{m.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <FGStockFilterDialog
                                location_slug={table.location_slug}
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
                                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-slate-700">{meta.total}</span> SKU
                                </span>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            tableId="fg-stock-table"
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

            <FGStockAdjustDialog
                open={adjustFg !== null}
                onOpenChange={(open) => { if (!open) setAdjustFg(null); }}
                fgName={adjustFg?.name}
                fgSlug={adjustFg?.slug}
            />
        </div>
    );
}
