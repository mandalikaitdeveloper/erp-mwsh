import { useMemo, useState, type ReactNode } from "react";
import { Plus, RefreshCw, Search, Trash2, Warehouse as WarehouseIcon, X } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { SelectFilter } from "@/components/ui/form/select";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { WAREHOUSE_TYPE } from "@erp/shared";
import { cn, formatNumber } from "@/lib/utils";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { useWarehouseActions, useWarehouseQuery, useWarehouseTableState } from "../use.warehouse";
import { WAREHOUSE_STOCK_ROLE_OPTIONS, WAREHOUSE_TYPE_LABELS } from "../warehouse.constants";
import { WarehouseFormDialog } from "./warehouse-form-dialog";
import { WAREHOUSE_DEFAULT_COLUMN_VISIBILITY, WarehouseColumns } from "./table/columns";

// The identifier stays visible on the left and the row actions on the right while the table scrolls (DS-G02, DS-G04).
const WAREHOUSE_DEFAULT_PINNING = { left: ["name"], right: ["actions"] };

const TYPE_OPTIONS = WAREHOUSE_TYPE.map((type) => ({ value: type, label: WAREHOUSE_TYPE_LABELS[type] }));

// List report (floorplans.md): title + one primary, view tabs, filter row, table toolbar, table.
export function WarehouseList() {
    usePageTitle("Gudang");
    const table = useWarehouseTableState();
    const { hasAll } = usePermissions();
    // BR5: Daftar Gudang has no edit action; the row keeps only Hapus and Pulihkan, each with its keys.
    const canDelete = hasAll([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.delete]);
    const canRestore = hasAll([PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.restore]);

    const [createOpen, setCreateOpen] = useState(false);

    const { data, meta, isLoading, isFetching, isError, refetch } = useWarehouseQuery(table.queryParams);
    const { remove, restore, clean } = useWarehouseActions();

    // BR2: the column Transfer aktif shows only when the API sent the count (a holder of warehouse:transfer:read).
    const showActiveTransfers = data.some((row) => row.supply_summary?.active_transfer_count !== undefined);
    const columns = useMemo(
        () => WarehouseColumns({
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
            isTrashMode: table.isTrashMode,
            showActiveTransfers,
            onDelete: canDelete ? (slug) => remove.mutateAsync(slug) : undefined,
            onRestore: canRestore ? (slug) => restore.mutate(slug) : undefined,
            isRestoring: restore.isPending,
        }),
        [table.sortBy, table.sortOrder, table.onSort, table.isTrashMode, showActiveTransfers, canDelete, canRestore, remove, restore],
    );

    const hasFilters = Boolean(table.search || table.typeFilter || table.stockRoleFilter);
    const total = meta?.total ?? 0;
    const setView = (trash: boolean) => {
        if (trash !== table.isTrashMode) table.toggleTrashMode();
    };

    const renderToolbar = (columnSettings?: ReactNode) => (
        <WarehouseToolbar
            title={table.isTrashMode ? "Gudang di Sampah" : "Gudang"}
            total={total}
            tools={!table.isTrashMode && (
                <>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" className="text-muted-foreground" disabled={isFetching} onClick={() => void refetch()} aria-label="Muat Ulang Gudang">
                                <RefreshCw aria-hidden="true" className={cn("size-4", isFetching && "motion-safe:animate-spin")} />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>Muat ulang gudang</TooltipContent>
                    </Tooltip>
                    {columnSettings}
                </>
            )}
            trashAction={table.isTrashMode && canDelete && (
                <ConfirmDialog
                    trigger={
                        <Button variant="outline" size="sm" className="text-destructive" disabled={clean.isPending}>
                            <Trash2 aria-hidden="true" /> {clean.isPending ? "Mengosongkan..." : "Kosongkan Sampah"}
                        </Button>
                    }
                    title="Kosongkan Sampah Gudang?"
                    description="Penghapusan permanen mencakup gudang di Sampah, termasuk di luar hasil filter. Gudang yang punya riwayat stok item tetap di Sampah. Proses berhenti jika outlet atau dokumen QC masih merujuk gudang di Sampah. Data yang dihapus tidak bisa dipulihkan."
                    confirmLabel="Kosongkan Sampah"
                    variant="destructive"
                    onConfirm={async () => { await clean.mutateAsync(); }}
                />
            )}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Gudang</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Kelola lokasi gudang Finished Goods dan Raw Material.</p>
                </div>
                {!table.isTrashMode && (
                    <Can allOf={[PERMISSIONS.warehouse.read, PERMISSIONS.warehouse.create]}>
                        <Button size="sm" className="h-9" onClick={() => setCreateOpen(true)}>
                            <Plus aria-hidden="true" /> Tambah Gudang
                        </Button>
                    </Can>
                )}
            </header>

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="gap-0 p-0">
                    <div role="group" aria-label="Tampilan Daftar Gudang" className="flex flex-wrap items-center gap-1 border-b border-border px-3 pt-2 sm:px-4">
                        {([[false, "Aktif"], [true, "Sampah"]] as const).map(([trash, label]) => (
                            <Button
                                key={label}
                                type="button"
                                variant="ghost"
                                aria-pressed={table.isTrashMode === trash}
                                className="h-10 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
                                onClick={() => setView(trash)}
                            >
                                {label}
                            </Button>
                        ))}
                    </div>
                    <div role="group" aria-label="Cari dan Filter Gudang" className="grid grid-cols-2 items-start gap-2 border-b border-border p-3 sm:grid-cols-[minmax(12rem,2fr)_repeat(2,minmax(9rem,1fr))_auto] sm:p-4">
                        <InputGroup className="col-span-2 min-w-0 rounded-md bg-card shadow-none sm:col-span-1">
                            <InputGroupAddon>
                                <Search aria-hidden="true" className="size-4 text-muted-foreground" />
                            </InputGroupAddon>
                            <InputGroupInput
                                placeholder="Cari nama gudang"
                                aria-label="Cari nama gudang"
                                value={table.search}
                                className="h-9 text-sm"
                                onChange={(event) => table.setSearch(event.target.value)}
                            />
                            {table.search && (
                                <InputGroupAddon align="inline-end">
                                    <InputGroupButton size="icon-xs" aria-label="Hapus Kata Kunci" onClick={() => table.setSearch("")}>
                                        <X aria-hidden="true" />
                                    </InputGroupButton>
                                </InputGroupAddon>
                            )}
                        </InputGroup>
                        <SelectFilter
                            aria-label="Tipe Gudang"
                            placeholder="Semua Tipe"
                            value={table.typeFilter ?? null}
                            options={TYPE_OPTIONS}
                            onChange={(value) => table.setTypeFilter(WAREHOUSE_TYPE.find((type) => type === value))}
                            onReset={() => table.setTypeFilter(undefined)}
                        />
                        <SelectFilter
                            aria-label="Peran Stok"
                            placeholder="Semua Peran Stok"
                            value={table.stockRoleFilter ?? null}
                            options={WAREHOUSE_STOCK_ROLE_OPTIONS}
                            onChange={(value) => table.setStockRoleFilter(value === "STANDARD" || value === "QC_INCOMING" ? value : undefined)}
                            onReset={() => table.setStockRoleFilter(undefined)}
                        />
                        {hasFilters && (
                            <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={table.resetFilters}>
                                Atur Ulang
                            </Button>
                        )}
                    </div>
                </CardHeader>

                <CardContent className="space-y-3 px-3 pb-3 sm:px-4 sm:pb-4">
                    {(isLoading || data.length === 0) && renderToolbar()}
                    {isError && (
                        <Alert variant="destructive" className="rounded-md">
                            <AlertTitle>{data.length > 0 ? "Daftar gudang gagal diperbarui" : "Gudang tidak dapat dimuat"}</AlertTitle>
                            <AlertDescription>
                                <p>Periksa koneksi, lalu muat ulang daftar.</p>
                                <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>Muat Ulang Daftar</Button>
                            </AlertDescription>
                        </Alert>
                    )}
                    {isLoading ? (
                        <TableSkeleton />
                    ) : data.length > 0 ? (
                        <DataTable
                            renderToolbar={renderToolbar}
                            tableId={table.isTrashMode ? "warehouse-trash-table" : "warehouse-list"}
                            defaultPinning={WAREHOUSE_DEFAULT_PINNING}
                            state={{ columnVisibility: WAREHOUSE_DEFAULT_COLUMN_VISIBILITY }}
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={total}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseWarehouseDTO) => row.slug}
                        />
                    ) : !isError && (
                        <WarehouseEmptyState hasFilters={hasFilters} isTrashMode={table.isTrashMode} />
                    )}
                </CardContent>
            </Card>

            <WarehouseFormDialog open={createOpen} onOpenChange={setCreateOpen} />
        </div>
    );
}

interface ToolbarProps {
    title: string;
    total: number;
    tools?: ReactNode;
    trashAction?: ReactNode;
}

/** One toolbar above the column headings: title and count left, table tools right (DS-B02, DS-B04). */
function WarehouseToolbar({ title, total, tools, trashAction }: ToolbarProps) {
    return (
        <div role="group" aria-label="Toolbar Daftar Gudang" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
            <h2 className="text-sm font-semibold text-foreground">
                {title}
                {total > 0 && <span className="ml-2 font-normal tabular-nums text-muted-foreground">({formatNumber(total)})</span>}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {tools}
                {trashAction}
            </div>
        </div>
    );
}

// Each empty case has its own text (DS-G06, ux-writing.md → Empty states).
function WarehouseEmptyState({ hasFilters, isTrashMode }: { hasFilters: boolean; isTrashMode: boolean }) {
    const title = hasFilters ? "Gudang tidak ditemukan" : isTrashMode ? "Sampah gudang kosong" : "Belum ada gudang";
    const description = hasFilters
        ? "Ubah pencarian atau filter."
        : isTrashMode
            ? "Gudang yang dihapus akan muncul di sini."
            : "Gudang yang ditambahkan akan muncul di daftar ini.";
    return (
        <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-center">
            <WarehouseIcon aria-hidden="true" className="size-6 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="text-sm text-muted-foreground">{description}</p>
        </div>
    );
}
