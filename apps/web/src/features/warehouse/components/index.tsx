import { useState } from "react";
import { Plus, Search, FilterX, Trash2, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_TYPE } from "@erp/shared";
import { cn } from "@/lib/utils";

import {
    useWarehouseQuery,
    useWarehouseTableState,
    useWarehouseActions,
} from "../use.warehouse";
import { WarehouseCardGrid, WarehouseCardGridSkeleton } from "./warehouse-card-grid";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import type { ResponseWarehouseDTO, QueryWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

const SORT_OPTIONS: {
    value: string;
    label: string;
    sortBy: NonNullable<QueryWarehouseDTO["sortBy"]>;
    sortOrder: "asc" | "desc";
}[] = [
    { value: "name:asc", label: "Nama (A-Z)", sortBy: "name", sortOrder: "asc" },
    { value: "name:desc", label: "Nama (Z-A)", sortBy: "name", sortOrder: "desc" },
    { value: "updated_at:desc", label: "Terbaru Diperbarui", sortBy: "updated_at", sortOrder: "desc" },
    { value: "updated_at:asc", label: "Terlama Diperbarui", sortBy: "updated_at", sortOrder: "asc" },
    { value: "created_at:desc", label: "Terbaru Dibuat", sortBy: "created_at", sortOrder: "desc" },
    { value: "created_at:asc", label: "Terlama Dibuat", sortBy: "created_at", sortOrder: "asc" },
];

export function WarehouseList() {
    usePageTitle("Gudang");
    const table = useWarehouseTableState();
    const { hasAll } = usePermissions();
    // BR6, BR7: a master action needs its key and `warehouse:read`; a Warehouse key never opens it.
    const canWrite = hasAll([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.update]);
    const canDelete = hasAll([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.delete]);
    const canRestore = hasAll([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.restore]);

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<ResponseWarehouseDTO | null>(null);

    const { data, meta, isLoading, isFetching, isError, refetch } = useWarehouseQuery(table.queryParams);
    const { remove, restore, clean } = useWarehouseActions();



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
                        {!table.isTrashMode && (
                            <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.create]}>
                                <Button
                                    size="sm"
                                    className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                                    onClick={() => setCreateOpen(true)}
                                >
                                    <Plus className="h-4 w-4 mr-2" /> Tambah Gudang
                                </Button>
                            </Can>
                        )}
                    </div>
                )}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-muted/50 p-4 rounded-md border border-border">
                        <div className="flex flex-1 flex-col md:flex-row md:flex-wrap items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-card">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-muted-foreground" />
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

                            <Select
                                value={`${table.sortBy}:${table.sortOrder}`}
                                onValueChange={(v) => {
                                    const opt = SORT_OPTIONS.find((o) => o.value === v);
                                    if (opt) table.patch({ sortBy: opt.sortBy, sortOrder: opt.sortOrder, page: 1 });
                                }}
                            >
                                <SelectTrigger size="sm" className="h-9 w-[180px] text-xs font-bold bg-card">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {SORT_OPTIONS.map((o) => (
                                        <SelectItem key={o.value} value={o.value} className="text-xs">
                                            {o.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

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
                                <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.delete]}>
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
                                        title="Kosongkan Sampah Gudang?"
                                        description="Penghapusan permanen mencakup gudang di Sampah, termasuk di luar hasil filter. Proses berhenti jika outlet atau dokumen QC masih merujuk gudang di Sampah. Data yang dihapus tidak bisa dipulihkan."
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
                    {isTableLoading ? (
                        <WarehouseCardGridSkeleton />
                    ) : (
                        <WarehouseCardGrid
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            onEdit={setEditing}
                            onDelete={(slug) => remove.mutate(slug)}
                            onRestore={(slug) => restore.mutate(slug)}
                            isTrashMode={table.isTrashMode}
                            canWrite={canWrite}
                            canDelete={canDelete}
                            canRestore={canRestore}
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
