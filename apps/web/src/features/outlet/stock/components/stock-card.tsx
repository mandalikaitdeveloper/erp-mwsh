import { useMemo, useCallback, useState } from "react";
import { Search, AlertTriangle, Boxes, Hash, Calendar, CheckCircle2 } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InfoTile } from "@/components/ui/info-tile";
import { ApiClientError } from "@/lib/api";
import type { QueryOutletStockDetailDTO } from "@erp/shared/outlet/stock/stock.schema";
import { useOutletStockDetail, useOutletStockDetailTableState } from "../use.stock";
import { formatQty, formatStockDate } from "../format";
import { getOutletStockDetailColumns, type StockDetailItem } from "./detail-columns";
import { FGRejectDialog, type RejectTarget } from "@/features/inventory/fg/stock/reject/components/reject-dialog";

export function OutletStockCard({
    slug,
    query,
    navigate,
    enabled,
    trashed,
}: {
    slug: string;
    query: QueryOutletStockDetailDTO;
    navigate: (next: QueryOutletStockDetailDTO, replace?: boolean) => void;
    enabled: boolean;
    trashed: boolean;
}) {
    // Unconditional hook calls at the top before any branching
    const { data, isLoading, isFetching, error, refetch } = useOutletStockDetail(
        slug,
        query,
        enabled && !trashed,
    );
    const { patch, search, setSearch } = useOutletStockDetailTableState(query, navigate);
    const [rejectTarget, setRejectTarget] = useState<RejectTarget | null>(null);

    const onSort = useCallback(
        (key: string) => {
            const typedKey = key as QueryOutletStockDetailDTO["sortBy"];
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
            getOutletStockDetailColumns({
                sortBy: query.sortBy,
                sortOrder: query.sortOrder,
                onSort,
                onReject: (item: StockDetailItem) => {
                    setRejectTarget({
                        fgSlug: item.fg_slug,
                        fgName: item.fg_name,
                        fgCode: item.fg_code,
                        locationType: "OUTLET",
                        locationSlug: slug,
                        goodQty: item.good_qty,
                    });
                },
            }),
        [query.sortBy, query.sortOrder, onSort, slug],
    );

    const monthPickerValue = useMemo(() => {
        const raw = query.period_month ?? data?.period_month;
        if (!raw) return undefined;
        const [y, m] = raw.split("-");
        const year = Number(y);
        const month = Number(m);
        if (Number.isNaN(year) || Number.isNaN(month)) return undefined;
        return { year, month };
    }, [query.period_month, data?.period_month]);

    const handleMonthChange = useCallback(
        (val: { month: number; year: number }) => {
            const formatted = `${val.year}-${String(val.month).padStart(2, "0")}`;
            patch({ period_month: formatted });
        },
        [patch],
    );

    if (trashed) {
        return (
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <h2 className="text-lg font-bold tracking-tight text-foreground uppercase">
                        Stok Finished Goods
                    </h2>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <p className="text-sm text-muted-foreground font-medium">
                        Stok tidak tersedia untuk outlet di trash.
                    </p>
                </CardContent>
            </Card>
        );
    }

    const is404 = error instanceof ApiClientError && error.status === 404;
    const isTableLoading = isLoading || isFetching;

    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="p-4 md:p-6 space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-lg font-bold tracking-tight text-foreground uppercase">
                            Stok Finished Goods
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Daftar saldo stok finished goods pada outlet.
                        </p>
                    </div>
                </div>

                {data && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        <InfoTile
                            icon={<Boxes className="size-3.5 text-primary" />}
                            label="SKU berstok"
                        >
                            {formatQty(data.summary.sku_count)}
                        </InfoTile>
                        <InfoTile
                            icon={<Hash className="size-3.5 text-foreground" />}
                            label="Total Fisik"
                        >
                            {formatQty(data.summary.total_qty)}
                        </InfoTile>
                        <InfoTile
                            icon={<CheckCircle2 className="size-3.5 text-success" />}
                            label="Good"
                        >
                            {formatQty(data.summary.good_qty)}
                        </InfoTile>
                        <InfoTile
                            icon={<AlertTriangle className="size-3.5 text-destructive" />}
                            label="Reject"
                        >
                            {formatQty(data.summary.reject_qty)}
                        </InfoTile>
                        <InfoTile
                            icon={<Hash className="size-3.5 text-primary" />}
                            label="Tersedia"
                        >
                            {formatQty(data.summary.available_qty)}
                        </InfoTile>
                        <InfoTile
                            icon={<Calendar className="size-3.5 text-muted-foreground" />}
                            label="Update terakhir"
                        >
                            {formatStockDate(data.summary.last_updated_at)}
                        </InfoTile>
                    </div>
                )}

                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between bg-muted/50 p-4 rounded-md border border-border">
                    <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
                        <InputGroup className="w-full sm:w-72 bg-card">
                            <InputGroupAddon>
                                <Search className="h-4 w-4 text-muted-foreground" />
                            </InputGroupAddon>
                            <InputGroupInput
                                placeholder="Cari nama atau kode FG..."
                                value={search}
                                className="h-9 text-xs font-medium"
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </InputGroup>

                        <div className="w-full sm:w-44">
                            <MonthPicker
                                value={monthPickerValue}
                                onChange={handleMonthChange}
                                placeholder="Pilih Bulan"
                            />
                        </div>

                        <div className="flex items-center gap-2 px-2 py-1.5 rounded-md border border-border bg-card">
                            <Switch
                                id="include-zero"
                                checked={query.include_zero ?? false}
                                onCheckedChange={(checked) => patch({ include_zero: checked })}
                            />
                            <Label htmlFor="include-zero" className="text-xs font-semibold cursor-pointer">
                                Tampilkan qty 0
                            </Label>
                        </div>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="p-6 border-t border-border">
                {is404 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                        <AlertTriangle className="h-8 w-8 text-muted-foreground mb-2" />
                        <p className="text-sm font-bold text-foreground">Outlet tidak ditemukan.</p>
                    </div>
                ) : error ? (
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
                            Belum ada data stok untuk outlet ini.
                        </p>
                    </div>
                ) : (
                    <DataTable
                        tableId="outlet-stock-detail-table"
                        columns={columns}
                        data={data?.items ?? []}
                        page={query.page ?? 1}
                        pageSize={query.take ?? 25}
                        total={data?.total ?? 0}
                        onPageChange={(page) => navigate({ ...query, page })}
                        onPageSizeChange={(take) => patch({ take })}
                        getRowId={(row) => row.fg_slug}
                    />
                )}
            </CardContent>

            {rejectTarget && (
                <FGRejectDialog
                    open={rejectTarget !== null}
                    onOpenChange={(v) => { if (!v) setRejectTarget(null); }}
                    target={rejectTarget}
                />
            )}
        </Card>
    );
}
