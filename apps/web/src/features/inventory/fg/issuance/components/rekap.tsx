import { useMemo } from "react";
import { Database, Download, FilterX, Search } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from "@/components/ui/input-group";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import {
    useIssuanceRekapQuery,
    useIssuanceRekapTableState,
    useActionIssuance,
    useAllChannels,
} from "../use.issuance";
import { RekapColumns } from "./table/rekap-columns";
import type { RekapItemDTO } from "@erp/shared/inventory/fg/issuance/issuance.schema";

function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

export function IssuanceRekap() {
    usePageTitle("Rekap Pengeluaran FG");
    const navigate = useNavigate();
    const table = useIssuanceRekapTableState();
    const { data, meta, isLoading, isFetching } = useIssuanceRekapQuery(
        table.queryParams,
    );
    const { exportRekapCsv } = useActionIssuance();
    const { channels: channelCatalog } = useAllChannels();

    const channelCols = useMemo<Array<[string, string]>>(() => {
        return channelCatalog
            .map((channel) => [channel.code, channel.name] as [string, string])
            .sort(([a], [b]) => a.localeCompare(b));
    }, [channelCatalog]);

    const columns = useMemo(
        () =>
            RekapColumns({
                channelCols,
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
            }),
        [channelCols, table.sortBy, table.sortOrder, table.onSort],
    );

    const onExport = () => {
        exportRekapCsv.mutate(table.queryParams, {
            onSuccess: (blob) =>
                downloadBlob(
                    blob,
                    `rekap-pengeluaran-fg-${table.queryParams.year}-${table.queryParams.month}.csv`,
                ),
        });
    };

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Rekap Pengeluaran FG
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Pivot qty per channel untuk satu periode.
                    </p>
                </div>
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                        navigate({
                            to: "/inventory/fg/issuance",
                            search: {
                                page: 1,
                                take: 10,
                                sortBy: "total_qty",
                                sortOrder: "desc",
                            },
                        })
                    }
                    className="font-bold text-slate-500 hover:bg-slate-100 rounded-md"
                >
                    <Database /> List Pengeluaran FG
                </Button>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-3 p-4 md:p-6">
                    <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-56">
                                <MonthPicker
                                    value={{
                                        month: table.queryParams.month,
                                        year: table.queryParams.year,
                                    }}
                                    onChange={({ month, year }) => table.setPeriod(year, month)}
                                />
                            </div>
                            <InputGroup className="w-full md:w-64 bg-white">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-slate-400" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    placeholder="Cari nama produk..."
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="ghost"
                                size="sm"
                                className={cn("h-9", !table.hasActiveFilters && "invisible")}
                                onClick={table.resetFilters}
                                aria-label="Reset filter"
                                title="Reset filter"
                            >
                                <FilterX className="h-4 w-4" />
                            </Button>
                            <Can perm={PERMISSIONS.inventory.fgIssuanceExport}>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="font-bold"
                                    onClick={onExport}
                                    disabled={exportRekapCsv.isPending}
                                >
                                    <Download className="h-4 w-4 mr-1" />{" "}
                                    {exportRekapCsv.isPending ? "Mengekspor..." : "Export"}
                                </Button>
                            </Can>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <div className="p-6">
                            <TableSkeleton />
                        </div>
                    ) : (
                        <DataTable
                            tableId="fg-issuance-rekap-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: RekapItemDTO) => row.fg_slug}
                        />
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
