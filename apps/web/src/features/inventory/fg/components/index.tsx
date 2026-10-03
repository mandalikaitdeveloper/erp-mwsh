import { useMemo, useState } from "react";
import {
    Search,
    Trash2,
    X,
    Printer,
    ToggleLeft,
} from "lucide-react";
import type { RowSelectionState } from "@tanstack/react-table";
import { usePageTitle } from "@/components/providers/page-title";

import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { getSelectedIds } from "@/components/ui/table/export";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { cn } from "@/lib/utils";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useInventoryFGQuery, useInventoryFGTableState, useActionInventoryFG } from "../use.fg";
import { FGColumns } from "./table/columns";
import { CreateFGDialog, EditFGDialog } from "./fg-form-dialog";
import { CreateFGBody } from "./form/create";
import { EditFGBody } from "./form/edit";
import { FGFilterDialog } from "./fg-filter-dialog";
import type { ResponseFGDTO } from "../fg.schema";

import { FGToolbar, FGCreateButton } from "./fg-toolbar";
import { FGSheetSyncDrawer } from "./fg-sheet-sync-drawer";
import { useFGSheetSync } from "../sheet/use.sheet";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { printFGList, rowsFromResponseFG } from "./fg-print";

export function FGList() {
    usePageTitle("Finished Goods");
    const table = useInventoryFGTableState();
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [createOpen, setCreateOpen] = useState(false);
    const [editSlug, setEditSlug] = useState<string | null>(null);
    const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);

    const { data, meta, isLoading, isFetching, refetch } = useInventoryFGQuery(table.queryParams);
    const { changeStatus, remove, restore, clean, exportCsv, printAll, bulkForecast } = useActionInventoryFG();
    const sheetSync = useFGSheetSync();
    const setError = useSetAtom(errorAtom);
    const { has } = usePermissions();
    const canViewForecast = has(PERMISSIONS.inventory.fgForecastRead);
    const canWriteFG = has(PERMISSIONS.inventory.fgWrite);

    const columns = useMemo(() =>
        FGColumns({
            ...table,
            onEdit: setEditSlug,
            onStatus: (slug, status) => changeStatus.mutate({ slug, status }),
            onDelete: (slug) => remove.mutate(slug),
            onRestore: (slug) => restore.mutate(slug),
            onResync: (slug) => sheetSync.resyncOne.mutate(slug),
            resyncDisabled: sheetSync.disabled,
            isTrashMode: table.isTrashMode,
            canViewForecast
        })
    , [table.sortBy, table.sortOrder, table.isTrashMode, table.onSort, changeStatus, remove, restore, sheetSync.resyncOne, sheetSync.disabled, canViewForecast]);

    const selectedSlugs = getSelectedIds(rowSelection);
    const hasSelected = selectedSlugs.length > 0;
    const isTableLoading = isLoading || isFetching;

    const activeFilterCount = [
        table.queryParams.gender,
        table.queryParams.status,
    ].filter((v) => v !== undefined && v !== null).length;

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Finished Goods</h1>
                    <p className="text-sm text-muted-foreground">Kelola master data produk jadi dan lifecycle statusnya.</p>
                </div>
                <Can perm={PERMISSIONS.inventory.fgWrite}>
                    <FGCreateButton onCreate={() => setCreateOpen(true)} />
                </Can>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 2xl:flex-row 2xl:items-center 2xl:justify-between">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-card">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-muted-foreground" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    placeholder="Cari kode atau nama produk..."
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>

                            <FGFilterDialog
                                gender={table.queryParams.gender}
                                status={table.queryParams.status}
                                activeCount={activeFilterCount}
                                onApply={(filters) => {
                                    table.setPage(1);
                                    table.patch(filters);
                                }}
                                onReset={() => table.resetFilters()}
                            />

                            {meta?.total !== undefined && (
                                <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-foreground">{meta.total}</span> hasil
                                </span>
                            )}
                        </div>

                        <FGToolbar
                            isFetching={isFetching}
                            onRefresh={() => void refetch()}
                            printAll={printAll}
                            exportCsv={exportCsv}
                            queryParams={table.queryParams}
                            onSync={() => setSyncDrawerOpen(true)}
                            onPopupBlocked={() => setError({ message: "Popup print diblokir browser. Izinkan popup untuk situs ini." })}
                        >
                            {table.isTrashMode && (
                                <Can perm={PERMISSIONS.inventory.fgDelete}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled={clean.isPending}
                                                className="h-9 gap-1 px-2 text-xs font-bold border-destructive/30 text-destructive hover:bg-destructive/10 shadow-none"
                                            >
                                                <Trash2 className="size-3.5 shrink-0" />
                                                {clean.isPending ? "Membersihkan..." : "Bersihkan Trash"}
                                            </Button>
                                        }
                                        title="Bersihkan Trash"
                                        description="Hapus permanen SEMUA produk yang ada di trash? Tindakan ini tidak bisa dibatalkan."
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
                                    "col-span-full h-9 gap-1 px-2 text-xs font-bold shadow-none sm:col-span-1",
                                    table.isTrashMode
                                        ? "bg-destructive hover:bg-destructive text-destructive-foreground border-destructive/25"
                                        : "bg-destructive/10 hover:bg-destructive/10 text-destructive border-destructive/25",
                                )}
                            >
                                <Trash2 className="size-3.5 shrink-0" />
                                {table.isTrashMode ? "Lihat Aktif" : "Trash"}
                            </Button>
                        </FGToolbar>
                    </div>

                    {hasSelected && (
                        <div className="flex items-center justify-between p-3 bg-primary/5 border border-primary/20 rounded-md animate-in fade-in slide-in-from-top-1">
                            <div className="flex items-center gap-3">
                                <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">
                                    {selectedSlugs.length} terpilih
                                </span>
                                <div className="h-4 w-px bg-primary/20" />
                                <div className="flex items-center gap-2">
                                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 text-xs font-bold text-success hover:bg-success/10"
                                            disabled={bulkForecast.isPending}
                                            onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: true })}
                                        >
                                            <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                            {bulkForecast.isPending ? "Memproses..." : "Tandai Others"}
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-8 text-xs font-bold text-foreground hover:bg-muted"
                                            disabled={bulkForecast.isPending}
                                            onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: false })}
                                        >
                                            <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                            {bulkForecast.isPending ? "Memproses..." : "Batal Others"}
                                        </Button>
                                        <div className="h-4 w-px bg-primary/20" />
                                    </Can>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-info hover:bg-info/10"
                                        onClick={() => {
                                            const selectedRows = data.filter((r) =>
                                                selectedSlugs.includes(r.slug),
                                            );
                                            const { columns, rows } = rowsFromResponseFG(selectedRows);
                                            const ok = printFGList(
                                                columns,
                                                rows,
                                                `Daftar Finished Goods (${selectedRows.length} item)`,
                                            );
                                            if (!ok) {
                                                setError({
                                                    message:
                                                        "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                                                });
                                            }
                                        }}
                                    >
                                        <Printer className="h-3.5 w-3.5 mr-1.5" /> Print PDF
                                    </Button>
                                </div>
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                onClick={() => setRowSelection({})}
                            >
                                <X className="h-4 w-4 text-primary" />
                            </Button>
                        </div>
                    )}
                </CardHeader>

                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            tableId="fg-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            enableMultiSelect={canWriteFG}
                            rowSelection={rowSelection}
                            onRowSelectionChange={setRowSelection}
                            getRowId={(row: ResponseFGDTO) => row.slug}
                        />
                    )}
                </CardContent>
            </Card>

            <CreateFGDialog open={createOpen} onOpenChange={setCreateOpen}>
                <CreateFGBody onSuccess={() => setCreateOpen(false)} onCancel={() => setCreateOpen(false)} />
            </CreateFGDialog>

            <EditFGDialog
                id={editSlug}
                open={!!editSlug}
                onOpenChange={(open) => !open && setEditSlug(null)}
            >
                {editSlug && (
                    <EditFGBody
                        slug={editSlug}
                        onSuccess={() => setEditSlug(null)}
                        onCancel={() => setEditSlug(null)}
                    />
                )}
            </EditFGDialog>

            <FGSheetSyncDrawer open={syncDrawerOpen} onOpenChange={setSyncDrawerOpen} />
        </div>
    );
}
