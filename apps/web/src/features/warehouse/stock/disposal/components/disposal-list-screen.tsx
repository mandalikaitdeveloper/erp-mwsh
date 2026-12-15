import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ItemStockDisposalStatus, type ItemStockDisposalStatusDTO } from "@erp/shared/enums";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { validateItemStockSearch } from "@/features/warehouse/stock/stock/stock-state";
import { DISPOSAL_PATHS, DISPOSAL_STATUS_LABELS, DISPOSAL_TYPE_CONFIG } from "../disposal.labels";
import type { ItemStockType } from "../disposal.service";
import { useDisposalList } from "../use.disposal";
import { useDisposalSearch } from "../use.disposal-search";
import { disposalColumns } from "./disposal-columns";

// Not a status value, so no domain code equals it (L335).
const ALL_STATUSES = "ALL";

/** Pemusnahan: the list report of disposals (ui.md S7e). Paged, as Riwayat Kondisi (A33). The one primary action is "Buat Pemusnahan", for the dispose key. */
export function DisposalListScreen({ type = "fg" }: { type?: ItemStockType }) {
    usePageTitle("Pemusnahan");
    const { has } = usePermissions();
    const { search, patch, input } = useDisposalSearch(type);
    const list = useDisposalList(search, type);
    const rows = list.data?.items ?? [];
    const filtered = Boolean(search.search) || Boolean(search.status);
    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar entityLabel="Dokumen pemusnahan" title="Dokumen pemusnahan" total={list.data?.total ?? 0} selectedCount={0} columnSettings={columnSettings} isFetching={list.isFetching} onClearSelection={() => undefined} onRefresh={() => void list.refetch()} />
    );
    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <Link to={DISPOSAL_PATHS[type].stock} search={validateItemStockSearch({})} className="text-sm text-primary">{DISPOSAL_TYPE_CONFIG[type].stockBack}</Link>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold">Pemusnahan</h1>
                {has(DISPOSAL_TYPE_CONFIG[type].dispose) && <Button asChild><Link to={DISPOSAL_PATHS[type].create}>Buat Pemusnahan</Link></Button>}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
                <Input aria-label="Cari pemusnahan" placeholder="Cari nomor dokumen, SKU, atau nama" value={input.value} onChange={(event) => input.setValue(event.target.value)} />
                <Select value={search.status ?? ALL_STATUSES} onValueChange={(value) => patch({ status: value === ALL_STATUSES ? undefined : (value as ItemStockDisposalStatusDTO) })}>
                    <SelectTrigger aria-label="Status" className="h-9 w-full bg-card sm:w-56"><SelectValue placeholder="Semua" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_STATUSES}>Semua</SelectItem>
                        {ItemStockDisposalStatus.map((status) => <SelectItem key={status} value={status}>{DISPOSAL_STATUS_LABELS[status]}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
            {list.isError && <Alert variant="destructive"><AlertTitle>Pemusnahan gagal dimuat. Coba lagi.</AlertTitle><AlertDescription><Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>Muat ulang</Button></AlertDescription></Alert>}
            {list.isLoading ? <TableSkeleton /> : rows.length ? (
                <DataTable tableId={`item-stock-disposal-${type}`} columns={disposalColumns[type]} data={rows} renderToolbar={toolbar}
                    page={search.page} pageSize={search.take} total={list.data?.total ?? 0}
                    onPageChange={(page) => patch({ page })} onPageSizeChange={(take) => patch({ take, page: 1 })}
                    virtualize={false} getRowId={(row) => row.slug} />
            ) : <>{toolbar()}{!list.isError && <p>{filtered ? "Tidak ada dokumen yang cocok. Ubah pencarian atau filter." : "Belum ada dokumen."}</p>}</>}
        </div>
    );
}
