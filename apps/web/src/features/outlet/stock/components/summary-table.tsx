import { useMemo, useCallback } from "react";
import { Search, RefreshCw, AlertTriangle } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { usePageTitle } from "@/components/providers/page-title";
import { cn } from "@/lib/utils";
import type { QueryOutletStockDTO } from "@erp/shared/outlet/stock/stock.schema";
import { OUTLET_TYPE } from "@erp/shared";
import { OUTLET_TYPE_LABELS } from "@/features/outlet/outlet.schema";
import { useOutletStockList, useOutletStockSummaryTableState } from "../use.stock";
import { getOutletStockSummaryColumns } from "./summary-columns";

export function OutletStockSummary({
    query,
    navigate,
}: {
    query: QueryOutletStockDTO;
    navigate: (next: QueryOutletStockDTO, replace?: boolean) => void;
}) {
    usePageTitle("Stok Outlet");
    const { patch, search, setSearch } = useOutletStockSummaryTableState(query, navigate);
    const { data, isLoading, isFetching, error, refetch } = useOutletStockList(query);

    const onSort = useCallback(
        (key: string) => {
            const typedKey = key as QueryOutletStockDTO["sortBy"];
            if (query.sortBy === typedKey) {
                patch({ sortOrder: query.sortOrder === "asc" ? "desc" : "asc" });
            } else {
                patch({ sortBy: typedKey, sortOrder: "asc" });
            }
        },
        [query.sortBy, query.sortOrder, patch],
    );

    const columns = useMemo(
        () =>
            getOutletStockSummaryColumns({
                sortBy: query.sortBy,
                sortOrder: query.sortOrder,
                onSort,
                periodMonth: query.period_month,
            }),
        [query.sortBy, query.sortOrder, onSort, query.period_month],
    );

    const monthPickerValue = useMemo(() => {
        if (!query.period_month) return undefined;
        const [y, m] = query.period_month.split("-");
        const year = Number(y);
        const month = Number(m);
        if (Number.isNaN(year) || Number.isNaN(month)) return undefined;
        return { year, month };
    }, [query.period_month]);

    const handleMonthChange = useCallback(
        (val: { month: number; year: number }) => {
            const formatted = `${val.year}-${String(val.month).padStart(2, "0")}`;
            patch({ period_month: formatted });
        },
        [patch],
    );

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Stok Outlet
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Monitoring persediaan finished goods di setiap outlet aktif.
                    </p>
                </div>
                <div className="flex items-center gap-2 mt-4 md:mt-0">
                    <Button
                        variant="outline"
                        size="sm"
                        className="font-bold border-border"
                        disabled={isFetching}
                        onClick={() => void refetch()}
                    >
                        <RefreshCw className={cn("h-4 w-4 mr-2", isFetching && "animate-spin")} />
                        {isFetching ? "Memuat..." : "Refresh"}
                    </Button>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-muted/50 p-4 rounded-md border border-border">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-card">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-muted-foreground" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    placeholder="Cari kode atau nama outlet..."
                                    value={search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => setSearch(e.target.value)}
                                />
                            </InputGroup>

                            <Select
                                value={query.type ?? "ALL"}
                                onValueChange={(val) => patch({ type: val === "ALL" ? undefined : (val as QueryOutletStockDTO["type"]) })}
                            >
                                <SelectTrigger className="w-full md:w-40 h-9 bg-card">
                                    <SelectValue placeholder="Semua tipe" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL">Semua tipe</SelectItem>
                                    {OUTLET_TYPE.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {OUTLET_TYPE_LABELS[t] ?? t}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <div className="w-full md:w-44">
                                <MonthPicker
                                    value={monthPickerValue}
                                    onChange={handleMonthChange}
                                    placeholder="Bulan As-of"
                                />
                            </div>

                            {data?.total !== undefined && (
                                <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-foreground">{data.total}</span> outlet
                                </span>
                            )}
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="p-6 border-t border-border">
                    {error ? (
                        <Alert variant="destructive" className="mb-4">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertTitle>Terjadi kesalahan</AlertTitle>
                            <AlertDescription className="flex items-center justify-between gap-2">
                                <span>Gagal memuat stok outlet.</span>
                                <Button
                                    variant="outline"
                                    size="xs"
                                    onClick={() => void refetch()}
                                    className="border-destructive/30"
                                >
                                    Coba lagi
                                </Button>
                            </AlertDescription>
                        </Alert>
                    ) : isTableLoading && !data ? (
                        <div className="p-6">
                            <TableSkeleton />
                        </div>
                    ) : data && data.items.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-center">
                            <p className="text-sm font-medium text-muted-foreground">
                                Tidak ada outlet yang cocok.
                            </p>
                        </div>
                    ) : (
                        <DataTable
                            tableId="outlet-stock-summary-table"
                            columns={columns}
                            data={data?.items ?? []}
                            page={query.page ?? 1}
                            pageSize={query.take ?? 25}
                            total={data?.total ?? 0}
                            onPageChange={(page) => navigate({ ...query, page })}
                            onPageSizeChange={(take) => patch({ take })}
                            getRowId={(row) => row.slug}
                        />
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
