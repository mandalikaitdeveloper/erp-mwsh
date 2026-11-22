import { usePageTitle } from "@/components/providers/page-title";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { warehouseScopeOf } from "@erp/shared/rbac/warehouse-access";
import { Link } from "@tanstack/react-router";
import { useTransferList, useTransferTableState, useTransferWarehouses } from "../use.transfer";
import { transferEntityLabels, transferStatusGroupLabels } from "../transfer.labels";
import { TransferListTable } from "./transfer-list-table";

const STATUS_GROUPS = ["all", "draft", "preparing", "pending_approval", "ready_to_send", "in_transit", "completed", "cancelled"] as const;

function emptyMessage({ total, hasFilters, hasSearch, statusGroup, hasWarehouseAccess }: { total: number; hasFilters: boolean; hasSearch: boolean; statusGroup: string; hasWarehouseAccess: boolean }) {
  if (total === 0 && !hasFilters && !hasSearch && statusGroup === "all" && !hasWarehouseAccess) return "Belum ada transfer stok di gudang yang dapat Anda akses.";
  if (total === 0 && !hasFilters && !hasSearch && statusGroup === "all") return "Belum ada transfer stok. Buat transfer dari halaman Detail Gudang atau tombol Buat Transfer Stok.";
  if (hasSearch) return "Tidak ada transfer yang sesuai dengan pencarian.";
  if (hasFilters) return "Tidak ada transfer yang sesuai dengan filter.";
  return "Belum ada transfer pada status ini.";
}

export function TransferList() {
  usePageTitle("Transfer Stok");
  const table = useTransferTableState();
  const list = useTransferList(table.queryParams);
  const warehouses = useTransferWarehouses({ purpose: "filter" });
  const permissions = usePermissions();
  const warehouseScope = warehouseScopeOf(permissions.perms, permissions.isSuperAdmin);
  const hasWarehouseAccess = warehouseScope.all || warehouseScope.slugs.length > 0;
  const data = list.data;
  const filtered = Boolean(table.queryParams.entity_type || table.queryParams.source_warehouse || table.queryParams.destination_warehouse);

  return (
    <section aria-label="Daftar Transfer Stok" className="flex w-full flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-xl font-bold text-foreground">Transfer Stok</h1><p className="text-sm text-muted-foreground">Daftar perpindahan stok antar gudang.</p></div>
        <Can perm={PERMISSIONS.warehouse.transferWrite}>
          <Button asChild><Link to="/warehouse/transfer/new">Buat Transfer Stok</Link></Button>
        </Can>
      </header>
      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="gap-4 p-4">
          <div className="flex flex-wrap gap-2 border-b border-border" role="tablist" aria-label="Filter status transfer">
            {STATUS_GROUPS.map((group) => {
              const count = group === "all"
                ? Object.values(data?.group_counts ?? {}).reduce((total, groupCount) => total + groupCount, 0)
                : data?.group_counts[group] ?? 0;
              return <Button key={group} type="button" role="tab" aria-selected={table.statusGroup === group} variant="ghost" size="sm" className="h-auto rounded-none border-b-2 border-transparent px-3 py-2 text-xs font-bold aria-selected:border-primary aria-selected:text-primary" onClick={() => table.setStatusGroup(group)}>{transferStatusGroupLabels[group]} ({count})</Button>;
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Input aria-label="Cari nomor" placeholder="Cari nomor" value={table.search} onChange={(event) => table.setSearch(event.target.value)} className="w-full sm:w-60" />
            <Select value={table.queryParams.entity_type ?? "all"} onValueChange={(value) => table.setEntityType(value === "RM" || value === "FG" ? value : undefined)}>
              <SelectTrigger aria-label="Jenis"><SelectValue placeholder="Jenis" /></SelectTrigger><SelectContent><SelectItem value="all">Semua jenis</SelectItem><SelectItem value="RM">{transferEntityLabels.RM}</SelectItem><SelectItem value="FG">{transferEntityLabels.FG}</SelectItem></SelectContent>
            </Select>
            <Select value={table.queryParams.source_warehouse ?? "all"} onValueChange={(value) => table.setSourceWarehouse(value === "all" ? undefined : value)}>
              <SelectTrigger aria-label="Gudang asal"><SelectValue placeholder="Gudang asal" /></SelectTrigger><SelectContent><SelectItem value="all">Semua gudang asal</SelectItem>{(warehouses.data ?? []).map((warehouse) => <SelectItem key={warehouse.slug} value={warehouse.slug}>{warehouse.name}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={table.queryParams.destination_warehouse ?? "all"} onValueChange={(value) => table.setDestinationWarehouse(value === "all" ? undefined : value)}>
              <SelectTrigger aria-label="Gudang tujuan"><SelectValue placeholder="Gudang tujuan" /></SelectTrigger><SelectContent><SelectItem value="all">Semua gudang tujuan</SelectItem>{(warehouses.data ?? []).map((warehouse) => <SelectItem key={warehouse.slug} value={warehouse.slug}>{warehouse.name}</SelectItem>)}</SelectContent>
            </Select>
            {filtered || table.queryParams.search ? <Button type="button" variant="ghost" onClick={table.reset}>Reset</Button> : null}
          </div>
        </CardHeader>
        <CardContent className="border-t border-border p-4">
          {list.isLoading || list.isFetching ? <TableSkeleton /> : list.isError ? <Alert variant="destructive" className="flex flex-col items-start gap-3"><AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription><Button type="button" variant="outline" onClick={() => void list.refetch()}>Coba Lagi</Button></Alert> : data?.items.length ? (
            <TransferListTable rows={data.items} page={table.queryParams.page ?? 1} take={table.queryParams.take ?? 20} total={data.total} onPageChange={table.setPage} onPageSizeChange={table.setPageSize} />
          ) : <p className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{emptyMessage({ total: data?.total ?? 0, hasFilters: filtered, hasSearch: Boolean(table.queryParams.search?.trim()), statusGroup: table.statusGroup, hasWarehouseAccess })}</p>}
        </CardContent>
      </Card>
    </section>
  );
}
