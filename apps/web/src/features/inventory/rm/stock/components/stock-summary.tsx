import { useMemo } from "react";
import { Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useRMStockSummaryQuery, useRMStockSummaryTableState } from "../use.stock";
import { RMStockSummaryColumns } from "./summary-table/columns";

export function RMStockSummaryPage() {
    usePageTitle("Summary Stok RM");
    const table = useRMStockSummaryTableState();
    const { data, meta, isLoading, isFetching } = useRMStockSummaryQuery(table.queryParams);
    const columns = useMemo(() => RMStockSummaryColumns(), []);
    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Summary Stok RM
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Total qty per bulan (7 bulan terakhir), lintas semua lokasi.
                </p>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <InputGroup className="w-full md:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari RM barcode / nama..." value={table.search}
                            className="h-9 text-xs font-medium"
                            onChange={(e) => table.setSearch(e.target.value)} />
                    </InputGroup>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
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
