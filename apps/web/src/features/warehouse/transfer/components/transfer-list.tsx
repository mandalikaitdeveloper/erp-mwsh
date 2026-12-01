import type { ReactNode } from "react";
import { ArrowLeftRight, Plus, RefreshCw, Search, X } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { SelectFilter } from "@/components/ui/form/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { PERMISSIONS } from "@/shared/permissions";
import { usePermissions } from "@/features/auth/use.permissions";
import { cn, formatNumber } from "@/lib/utils";
import { warehouseScopeOf } from "@erp/shared/rbac/warehouse-access";
import { STOCK_TRANSFER_STATUS_GROUPS, type ResponseStockTransferListDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { Link } from "@tanstack/react-router";
import { useTransferList, useTransferTableState, useTransferWarehouses } from "../use.transfer";
import { transferEntityLabels, transferStatusGroupLabels } from "../transfer.labels";
import { TransferListTable } from "./transfer-list-table";

// "Perlu Tindakan Saya" is a filter (C4), not a status group: "Semua" sums the seven groups only.
const STATUS_TABS = ["my_tasks", "all"] as const;
const ENTITY_OPTIONS = [{ value: "RM", label: transferEntityLabels.RM }, { value: "FG", label: transferEntityLabels.FG }];

interface EmptyCase { title: string; description?: string }

function tabCount(group: (typeof STATUS_TABS)[number] | (typeof STOCK_TRANSFER_STATUS_GROUPS)[number], groupCounts: ResponseStockTransferListDTO["group_counts"] | undefined): number {
  if (!groupCounts) return 0;
  if (group === "all") return STOCK_TRANSFER_STATUS_GROUPS.reduce((sum, key) => sum + groupCounts[key], 0);
  return groupCounts[group] ?? 0;
}

// Each empty case has its own headline and description (DS-G06, ux-writing.md → Empty states).
function emptyCase({ total, hasFilters, hasSearch, statusGroup, hasWarehouseAccess }: { total: number; hasFilters: boolean; hasSearch: boolean; statusGroup: string; hasWarehouseAccess: boolean }): EmptyCase {
  if (total === 0 && !hasFilters && !hasSearch && statusGroup === "all" && !hasWarehouseAccess) return { title: "Belum ada transfer stok", description: "Belum ada transfer stok di gudang yang dapat Anda akses." };
  if (total === 0 && !hasFilters && !hasSearch && statusGroup === "all") return { title: "Belum ada transfer stok", description: "Buat transfer dari halaman Detail Gudang atau tombol Buat Transfer Stok." };
  if (total === 0 && !hasFilters && !hasSearch && statusGroup === "my_tasks") return { title: "Tidak ada transfer yang menunggu tindakan Anda." };
  if (hasSearch) return { title: "Transfer tidak ditemukan", description: "Tidak ada transfer yang sesuai dengan pencarian." };
  if (hasFilters) return { title: "Transfer tidak ditemukan", description: "Tidak ada transfer yang sesuai dengan filter." };
  return { title: "Belum ada transfer", description: "Belum ada transfer pada status ini." };
}

// List report (floorplans.md): title + one primary, status tabs, filter row, table toolbar, table.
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
  const hasSearch = Boolean(table.queryParams.search?.trim());
  const warehouseOptions = (warehouses.data ?? []).map((warehouse) => ({ value: warehouse.slug, label: warehouse.name }));
  const total = data?.total ?? 0;

  const renderToolbar = (columnSettings?: ReactNode) => (
    <div role="group" aria-label="Toolbar Daftar Transfer" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
      <h2 className="text-sm font-semibold text-foreground">
        Transfer Stok
        {total > 0 && <span className="ml-2 font-normal tabular-nums text-muted-foreground">({formatNumber(total)})</span>}
      </h2>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="text-muted-foreground" disabled={list.isFetching} onClick={() => void list.refetch()} aria-label="Muat Ulang Transfer">
              <RefreshCw aria-hidden="true" className={cn("size-4", list.isFetching && "motion-safe:animate-spin")} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Muat ulang transfer</TooltipContent>
        </Tooltip>
        {columnSettings}
      </div>
    </div>
  );

  const empty = emptyCase({ total, hasFilters: filtered, hasSearch, statusGroup: table.statusGroup, hasWarehouseAccess });

  return (
    <section aria-label="Daftar Transfer Stok" className="flex w-full min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Transfer Stok</h1>
          <p className="mt-1 text-sm text-muted-foreground">Daftar perpindahan stok antar gudang.</p>
        </div>
        <Can perm={PERMISSIONS.warehouse.transferWrite}>
          <Button asChild size="sm" className="h-9"><Link to="/warehouse/transfer/new"><Plus aria-hidden="true" /> Buat Transfer Stok</Link></Button>
        </Can>
      </header>
      <Card className="gap-0 rounded-md border-border py-0 shadow-none">
        <CardHeader className="gap-0 p-0">
          <div role="tablist" aria-label="Filter status transfer" className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-border px-3 pt-2 sm:px-4">
            {STATUS_TABS.map((group) => {
              const count = tabCount(group, data?.group_counts);
              return (
                <Button key={group} type="button" role="tab" aria-selected={group === "all" ? table.statusGroup !== "my_tasks" : table.statusGroup === group} variant="ghost" className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-selected:border-primary aria-selected:text-primary" onClick={() => table.setStatusGroup(group)}>
                  {transferStatusGroupLabels[group]} ({count})
                </Button>
              );
            })}
          </div>
          <div role="group" aria-label="Cari dan Filter Transfer" className="grid grid-cols-2 items-start gap-2 border-b border-border p-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] sm:p-4">
            <InputGroup className="col-span-2 min-w-0 rounded-md bg-card shadow-none sm:col-span-1 sm:min-w-52">
              <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
              <InputGroupInput aria-label="Cari nomor" placeholder="Cari nomor transfer" value={table.search} className="h-9 text-sm" onChange={(event) => table.setSearch(event.target.value)} />
              {table.search && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton size="icon-xs" aria-label="Hapus Kata Kunci" onClick={() => table.setSearch("")}><X aria-hidden="true" /></InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
            <SelectFilter aria-label="Status" placeholder="Semua Status" value={STOCK_TRANSFER_STATUS_GROUPS.some((group) => group === table.statusGroup) ? table.statusGroup : null} options={STOCK_TRANSFER_STATUS_GROUPS.map((group) => ({ value: group, label: `${transferStatusGroupLabels[group]} (${tabCount(group, data?.group_counts)})` }))} onChange={(value) => { const group = STOCK_TRANSFER_STATUS_GROUPS.find((item) => item === value); if (group) table.setStatusGroup(group); }} onReset={() => table.setStatusGroup("all")} />
            <SelectFilter aria-label="Jenis" placeholder="Semua Jenis" value={table.queryParams.entity_type ?? null} options={ENTITY_OPTIONS}
              onChange={(value) => table.setEntityType(value === "RM" || value === "FG" ? value : undefined)} onReset={() => table.setEntityType(undefined)} />
            <SelectFilter aria-label="Gudang asal" placeholder="Semua Gudang Asal" canSearching value={table.queryParams.source_warehouse ?? null} options={warehouseOptions}
              onChange={(value) => table.setSourceWarehouse(String(value))} onReset={() => table.setSourceWarehouse(undefined)} />
            <SelectFilter aria-label="Gudang tujuan" placeholder="Semua Gudang Tujuan" canSearching value={table.queryParams.destination_warehouse ?? null} options={warehouseOptions}
              onChange={(value) => table.setDestinationWarehouse(String(value))} onReset={() => table.setDestinationWarehouse(undefined)} />
            {filtered || hasSearch ? <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={table.reset}>Atur Ulang</Button> : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 px-3 pb-3 sm:px-4 sm:pb-4">
          {(list.isLoading || !data?.items.length) && renderToolbar()}
          {list.isError && (
            <Alert variant="destructive" className="flex flex-col items-start gap-3">
              <AlertDescription>Data transfer stok gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
              <Button type="button" variant="outline" onClick={() => void list.refetch()}>Coba Lagi</Button>
            </Alert>
          )}
          {list.isLoading ? <TableSkeleton /> : list.isError ? null : data?.items.length ? (
            <TransferListTable rows={data.items} page={table.queryParams.page ?? 1} take={table.queryParams.take ?? 20} total={data.total} renderToolbar={renderToolbar} onPageChange={table.setPage} onPageSizeChange={table.setPageSize} />
          ) : (
            <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-center">
              <ArrowLeftRight aria-hidden="true" className="size-6 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">{empty.title}</h3>
              {empty.description && <p className="text-sm text-muted-foreground">{empty.description}</p>}
              {table.statusGroup === "my_tasks" && <Button type="button" variant="outline" size="sm" onClick={() => table.setStatusGroup("all")}>Lihat Semua</Button>}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
