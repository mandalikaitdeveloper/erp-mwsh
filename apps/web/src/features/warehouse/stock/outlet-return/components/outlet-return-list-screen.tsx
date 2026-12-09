import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { validateItemStockSearch } from "@/features/warehouse/stock/stock/stock-state";
import { useOutletReturnList } from "../use.outlet-return";
import { useOutletReturnSearch } from "../use.outlet-return-search";
import { OUTLET_RETURN_MOVED_MESSAGE } from "../outlet-return.labels";
import { outletReturnColumns } from "./outlet-return-columns";

/** Retur Outlet: the list report of receipts (ui.md S7e). Paged, as Riwayat Kondisi (A33). From S7f it has no create action: an Alert points to the transfer return (BR83, AC158). */
export function OutletReturnListScreen() {
    usePageTitle("Retur Outlet");
    const { search, patch, input } = useOutletReturnSearch();
    const list = useOutletReturnList(search);
    const rows = list.data?.items ?? [];
    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar entityLabel="Retur outlet" title="Retur outlet" total={list.data?.total ?? 0} selectedCount={0} columnSettings={columnSettings} isFetching={list.isFetching} onClearSelection={() => undefined} onRefresh={() => void list.refetch()} />
    );
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link to="/warehouse/stock/fg" search={validateItemStockSearch({})} className="text-sm text-primary">Kembali ke Stok Finish Goods</Link>
            <h1 className="text-2xl font-bold">Retur Outlet</h1>
            <Alert><AlertDescription>{OUTLET_RETURN_MOVED_MESSAGE}</AlertDescription></Alert>
            <Input aria-label="Cari retur outlet" placeholder="Cari nomor dokumen, outlet, atau SKU" value={input.value} onChange={(event) => input.setValue(event.target.value)} />
            {list.isError && <Alert variant="destructive"><AlertTitle>Retur outlet gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>Muat ulang</Button></AlertDescription></Alert>}
            {list.isLoading ? <TableSkeleton /> : rows.length ? (
                <DataTable tableId="item-stock-outlet-return" columns={outletReturnColumns} data={rows} renderToolbar={toolbar}
                    page={search.page} pageSize={search.take} total={list.data?.total ?? 0}
                    onPageChange={(page) => patch({ page })} onPageSizeChange={(take) => patch({ take, page: 1 })}
                    virtualize={false} getRowId={(row) => row.slug} />
            ) : <>{toolbar()}{!list.isError && <p>{search.search ? "Tidak ada dokumen yang cocok. Ubah pencarian atau filter." : "Belum ada dokumen."}</p>}</>}
        </div>
    );
}
