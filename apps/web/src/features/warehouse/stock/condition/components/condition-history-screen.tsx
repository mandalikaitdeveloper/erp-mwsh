import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ItemStockConditionMove, type ItemStockConditionMoveDTO } from "@erp/shared/enums";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { conditionMoveOf } from "../condition-moves";
import { useConditionList } from "../use.condition";
import { useConditionSearch } from "../use.condition-search";
import { conditionHistoryColumns } from "./condition-history-columns";
import { validateItemStockSearch } from "@/features/warehouse/stock/stock/stock-state";

// Not a move value, so no domain code equals it (L335).
const ALL_MOVES = "ALL";

export function ConditionHistoryScreen() {
    usePageTitle("Riwayat Kondisi");
    const { search, patch, input } = useConditionSearch();
    const list = useConditionList(search);
    const rows = list.data?.items ?? [];
    const filtered = Boolean(search.search) || Boolean(search.move);
    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar entityLabel="Dokumen kondisi" title="Dokumen kondisi" total={list.data?.total ?? 0} selectedCount={0} columnSettings={columnSettings} isFetching={list.isFetching} onClearSelection={() => undefined} onRefresh={() => void list.refetch()} />
    );
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link to="/warehouse/stock/fg" search={validateItemStockSearch({})} className="text-sm text-primary">Kembali ke Stok Finish Goods</Link>
            <h1 className="text-2xl font-bold">Riwayat Kondisi</h1>
            <div className="flex flex-col gap-3 sm:flex-row">
                <Input aria-label="Cari dokumen kondisi" placeholder="Cari nomor dokumen, SKU, atau nama" value={input.value} onChange={(event) => input.setValue(event.target.value)} />
                <Select value={search.move ?? ALL_MOVES} onValueChange={(value) => patch({ move: value === ALL_MOVES ? undefined : (value as ItemStockConditionMoveDTO) })}>
                    <SelectTrigger aria-label="Perpindahan" className="h-9 w-full bg-card sm:w-56"><SelectValue placeholder="Semua" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_MOVES}>Semua</SelectItem>
                        {ItemStockConditionMove.map((move) => <SelectItem key={move} value={move}>{conditionMoveOf(move).label}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
            {list.isError && <Alert variant="destructive"><AlertTitle>Riwayat kondisi gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>Coba Lagi</Button></AlertDescription></Alert>}
            {list.isLoading ? <TableSkeleton /> : rows.length ? (
                <DataTable tableId="item-stock-condition-history" columns={conditionHistoryColumns} data={rows} renderToolbar={toolbar}
                    page={search.page} pageSize={search.take} total={list.data?.total ?? 0}
                    onPageChange={(page) => patch({ page })} onPageSizeChange={(take) => patch({ take, page: 1 })}
                    virtualize={false} getRowId={(row) => row.slug} />
            ) : <>{toolbar()}{!list.isError && <p>{filtered ? "Tidak ada dokumen yang cocok. Ubah pencarian atau filter." : "Belum ada dokumen."}</p>}</>}
        </div>
    );
}
