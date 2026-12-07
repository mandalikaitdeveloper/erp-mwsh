import { useMemo, useState } from "react";
import { Plus, Search, FilterX, Trash2, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { OUTLET_TYPE } from "@erp/shared";
import { warehouseScopeOf } from "@erp/shared/rbac/warehouse-access";
import { cn } from "@/lib/utils";

import { useOutletQuery, useOutletTableState, useOutletActions } from "../use.outlet";
import { OutletColumns } from "./table/columns";
import { OutletFormDialog } from "./outlet-form-dialog";
import { OUTLET_TYPE_LABELS } from "../outlet.schema";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";

export function OutletList() {
    usePageTitle("Toko / Outlet");
    const table = useOutletTableState();
    const permissions = usePermissions();
    const { has } = permissions;
    // Tambah Outlet also loads the Gudang Pemasok Utama options from the Warehouse list (needs a Warehouse read key).
    const hasWarehouseRead = warehouseScopeOf(permissions.perms, permissions.isSuperAdmin);
    const canCreate = has(PERMISSIONS.outlet.create) && (hasWarehouseRead.all || hasWarehouseRead.slugs.length > 0);
    const canWrite = has(PERMISSIONS.outlet.update);
    const canDelete = has(PERMISSIONS.outlet.delete);
    const canRestore = has(PERMISSIONS.outlet.restore);

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<ResponseOutletDTO | null>(null);

    const { data, meta, isLoading, isFetching, isError, refetch } = useOutletQuery(table.queryParams);
    const { remove, restore, clean } = useOutletActions();

    const columns = useMemo(
        () =>
            OutletColumns({
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
                onEdit: setEditing,
                onDelete: (slug) => remove.mutate(slug),
                onRestore: (slug) => restore.mutate(slug),
                isTrashMode: table.isTrashMode,
                canWrite,
                canDelete,
                canRestore,
            }),
        [
            table.sortBy,
            table.sortOrder,
            table.onSort,
            table.isTrashMode,
            remove,
            restore,
            canWrite,
            canDelete,
            canRestore,
        ],
    );

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Toko / Outlet
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Kelola master data outlet dan rute pemasok gudang FG.
                    </p>
                </div>
                {(!table.isTrashMode || isError) && (
                    <div className="flex flex-wrap items-center gap-2 mt-4 md:mt-0">
                        <Button
                            variant="outline"
                            size="sm"
                            className="font-bold border-border"
                            disabled={isFetching}
                            onClick={() => refetch()}
                        >
                            <RefreshCw className={cn("h-4 w-4 mr-2", isFetching && "animate-spin")} />
                            {isFetching ? "Memuat..." : "Refresh"}
                        </Button>
                        {!table.isTrashMode && canCreate && (
                            <Button
                                size="sm"
                                className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                                onClick={() => setCreateOpen(true)}
                            >
                                <Plus className="h-4 w-4 mr-2" /> Tambah Outlet
                            </Button>
                        )}
                    </div>
                )}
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
                                    placeholder="Cari nama atau kode outlet..."
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>

                            <div className="flex items-center gap-1">
                                <Button
                                    variant={table.typeFilter === undefined ? "default" : "outline"}
                                    size="sm"
                                    onClick={() => table.setTypeFilter(undefined)}
                                    className={cn(
                                        "h-9 px-3 text-[10px] font-black uppercase tracking-widest shadow-none",
                                        table.typeFilter === undefined
                                            ? "bg-primary text-primary-foreground border-primary"
                                            : "border-border text-muted-foreground",
                                    )}
                                >
                                    Semua
                                </Button>
                                {OUTLET_TYPE.map((t) => (
                                    <Button
                                        key={t}
                                        variant={table.typeFilter === t ? "default" : "outline"}
                                        size="sm"
                                        onClick={() => table.setTypeFilter(t)}
                                        className={cn(
                                            "h-9 px-3 text-[10px] font-black uppercase tracking-widest shadow-none",
                                            table.typeFilter === t
                                                ? "bg-primary text-primary-foreground border-primary"
                                                : "border-border text-muted-foreground",
                                        )}
                                    >
                                        {OUTLET_TYPE_LABELS[t]}
                                    </Button>
                                ))}
                            </div>

                            {(table.search || table.typeFilter) && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={table.resetFilters}
                                    className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground"
                                >
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                            {meta?.total !== undefined && (
                                <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-foreground">{meta.total}</span> hasil
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-2 justify-end shrink-0">
                            {table.isTrashMode && (
                                <Can perm={PERMISSIONS.outlet.delete}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled={clean.isPending}
                                                className="h-9 font-bold border-destructive/30 text-destructive hover:bg-destructive/10 shadow-none"
                                            >
                                                <Trash2 className="h-4 w-4 mr-2" />
                                                {clean.isPending ? "Mengosongkan..." : "Kosongkan Sampah"}
                                            </Button>
                                        }
                                        title="Kosongkan Sampah Outlet?"
                                        description="Penghapusan permanen mencakup outlet di Sampah, termasuk di luar hasil filter. Outlet yang memiliki riwayat penugasan lokasi stok tetap disimpan. Data yang dihapus tidak bisa dipulihkan."
                                        confirmLabel="Kosongkan Sampah"
                                        variant="destructive"
                                        onConfirm={() => clean.mutate()}
                                    />
                                </Can>
                            )}
                            <Button
                                variant={table.isTrashMode ? "default" : "outline"}
                                size="sm"
                                onClick={table.toggleTrashMode}
                                className={cn(
                                    "h-9 font-bold transition-all shadow-none",
                                    table.isTrashMode
                                        ? "bg-destructive hover:bg-destructive text-destructive-foreground border-destructive/25"
                                        : "bg-destructive/10 hover:bg-destructive/10 text-destructive border-destructive/25",
                                )}
                            >
                                <Trash2 className="h-4 w-4 mr-2" />
                                {table.isTrashMode ? "Lihat Aktif" : "Trash"}
                            </Button>
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="p-6 border-t border-border">
                    {isError ? (
                        <TableLoadError object="outlet" onRetry={() => void refetch()} />
                    ) : isTableLoading ? (
                        <div className="p-6">
                            <TableSkeleton />
                        </div>
                    ) : (
                        <DataTable
                            renderToolbar={table.isTrashMode ? () => null : undefined}
                            tableId={table.isTrashMode ? "outlet-trash-table" : "outlet-table"}
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseOutletDTO) => row.slug}
                        />
                    )}
                </CardContent>
            </Card>

            <OutletFormDialog open={createOpen} onOpenChange={setCreateOpen} />
            <OutletFormDialog
                open={editing !== null}
                outlet={editing}
                onOpenChange={(open) => !open && setEditing(null)}
            />
        </div>
    );
}
