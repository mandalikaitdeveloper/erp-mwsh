import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useRejectList } from "../use.reject";
import { useRejectSearch } from "../use.reject-search";
import { rejectHistoryColumns } from "./reject-history-columns";
import { validateItemStockSearch } from "../../stock/stock-state";

export function RejectHistoryScreen() {
    usePageTitle("Riwayat Reject");
    const { search, patch, input } = useRejectSearch();
    const list = useRejectList(search);
    const rows = list.data?.items ?? [];
    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar entityLabel="Dokumen reject" title="Dokumen reject" total={list.data?.total ?? 0} selectedCount={0} columnSettings={columnSettings} isFetching={list.isFetching} onClearSelection={() => undefined} onRefresh={() => void list.refetch()} />
    );
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link to="/warehouse/item-stock/fg" search={validateItemStockSearch({})} className="text-sm text-primary">Kembali ke Stok Finish Goods</Link>
            <h1 className="text-2xl font-bold">Riwayat Reject</h1>
            <Input aria-label="Cari dokumen reject" placeholder="Cari nomor dokumen, SKU, atau nama" value={input.value} onChange={(event) => input.setValue(event.target.value)} />
            {list.isError && <Alert variant="destructive"><AlertTitle>Riwayat reject gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>Coba Lagi</Button></AlertDescription></Alert>}
            {list.isLoading ? <TableSkeleton /> : rows.length ? (
                <DataTable tableId="item-stock-reject-history" columns={rejectHistoryColumns} data={rows} renderToolbar={toolbar}
                    page={search.page} pageSize={search.take} total={list.data?.total ?? 0}
                    onPageChange={(page) => patch({ page })} onPageSizeChange={(take) => patch({ take, page: 1 })}
                    virtualize={false} getRowId={(row) => row.slug} />
            ) : <>{toolbar()}{!list.isError && <p>{search.search ? "Tidak ada dokumen yang cocok dengan pencarian." : "Belum ada dokumen reject."}</p>}</>}
        </div>
    );
}
