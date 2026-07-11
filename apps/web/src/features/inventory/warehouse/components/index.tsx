import { useMemo, useState } from "react";
import { Plus, Search, FilterX, Trash2, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_TYPE } from "@/shared/types";
import { cn } from "@/lib/utils";

import {
    useWarehouseQuery,
    useWarehouseTableState,
    useWarehouseActions,
} from "../use.warehouse";
import { WarehouseColumns } from "./table/columns";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WAREHOUSE_TYPE_LABELS, type ResponseWarehouseDTO } from "../warehouse.schema";

export function WarehouseList() {
    usePageTitle("Gudang");
    const table = useWarehouseTableState();
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.warehouse.update);
    const canDelete = has(PERMISSIONS.warehouse.delete);
    const canRestore = has(PERMISSIONS.warehouse.restore);

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<ResponseWarehouseDTO | null>(null);

    const { data, meta, isLoading, isFetching, refetch } = useWarehouseQuery(table.queryParams);
    const { remove, restore, clean } = useWarehouseActions();

    const columns = useMemo(
        () =>
            WarehouseColumns({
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
                        Gudang
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Kelola master data lokasi gudang (FG / RM).
                    </p>
                </div>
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
                    <Can perm={PERMISSIONS.warehouse.create}>
                        <Button
                            size="sm"
                            className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            onClick={() => setCreateOpen(true)}
                        >
                            <Plus className="h-4 w-4 mr-2" /> Tambah Gudang
                        </Button>
                    </Can>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-slate-50/50 p-4 rounded-md border border-slate-100">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-white">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-slate-400" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    placeholder="Cari nama gudang..."
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>

                            {/* Type membership filter (BE `type: { has }`). */}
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
                                {WAREHOUSE_TYPE.map((t) => (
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
                                        {WAREHOUSE_TYPE_LABELS[t]}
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
                                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-slate-700">{meta.total}</span> hasil
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-2 justify-end shrink-0">
                            {table.isTrashMode && (
                                <Can perm={PERMISSIONS.warehouse.delete}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled={clean.isPending}
                                                className="h-9 font-bold border-destructive/30 text-destructive hover:bg-destructive/10 shadow-none"
                                            >
                                                <Trash2 className="h-4 w-4 mr-2" />
                                                {clean.isPending ? "Membersihkan..." : "Bersihkan Trash"}
                                            </Button>
                                        }
                                        title="Bersihkan Trash"
                                        description="Hapus permanen SEMUA gudang yang ada di trash? Tindakan ini tidak bisa dibatalkan."
                                        confirmLabel="Ya, Hapus Permanen"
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
                                        ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                                        : "bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200",
                                )}
                            >
                                <Trash2 className="h-4 w-4 mr-2" />
                                {table.isTrashMode ? "Lihat Aktif" : "Trash"}
                            </Button>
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
                            tableId="warehouse-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseWarehouseDTO) => row.slug}
                        />
                    )}
                </CardContent>
            </Card>

            <WarehouseFormDialog open={createOpen} onOpenChange={setCreateOpen} />
            <WarehouseFormDialog
                open={editing !== null}
                warehouse={editing}
                onOpenChange={(open) => !open && setEditing(null)}
            />
        </div>
    );
}
