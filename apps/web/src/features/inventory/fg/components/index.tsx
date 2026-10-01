import { useMemo, useState } from "react";
import {
    Plus,
    Upload,
    Search,
    Trash2,
    X,
    Printer,
    RefreshCw,
    FileSpreadsheet,
    ToggleLeft,
} from "lucide-react";
import type { RowSelectionState } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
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

import { FGSheetLinkButton } from "./fg-sheet-link-button";
import { FGSheetSyncDrawer } from "./fg-sheet-sync-drawer";
import { FGExportButton } from "./fg-export-button";
import { FGPrintButton } from "./fg-print-button";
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
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Finished Goods
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Kelola master data produk jadi dan lifecycle statusnya.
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
                    <FGPrintButton
                        printAll={printAll}
                        queryParams={table.queryParams}
                        onPopupBlocked={() =>
                            setError({
                                message: "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                            })
                        }
                    />
                    <Can perm={PERMISSIONS.inventory.fgRead}>
                        <FGExportButton exportCsv={exportCsv} queryParams={table.queryParams} />
                    </Can>
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <FGSheetLinkButton />
                    </Can>
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="font-bold border-border text-warning"
                            onClick={() => setSyncDrawerOpen(true)}
                        >
                            <FileSpreadsheet className="h-4 w-4 mr-2" /> Sync Sheet
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <Button variant="outline" size="sm" className="font-bold border-border" asChild>
                            <Link to="/inventory/fg/import" className="flex items-center">
                                <Upload className="h-4 w-4 mr-2" /> Import
                            </Link>
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <Link to="/inventory/fg/builder" className="mr-2 inline-block">
                            <Button size="sm" variant="outline" className="font-bold border-primary text-primary hover:bg-primary/10">
                                <Plus className="h-4 w-4 mr-2" /> Buat Lengkap
                            </Button>
                        </Link>
                        <Button
                            size="sm"
                            className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            onClick={() => setCreateOpen(true)}
                        >
                            <Plus className="h-4 w-4 mr-2" /> Tambah FG
                        </Button>
                    </Can>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col xl:flex-row gap-3 justify-between items-stretch xl:items-center bg-muted/50 p-4 rounded-md border border-border">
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

                        <div className="flex items-center gap-2 justify-end shrink-0">
                            {table.isTrashMode && (
                                <Can perm={PERMISSIONS.inventory.fgDelete}>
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

                    {hasSelected && (
                        <div className="flex items-center justify-between p-3 bg-primary/5 border border-primary/20 rounded-md animate-in fade-in slide-in-from-top-1">
                            <div className="flex items-center gap-3">
                                <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">
                                    {selectedSlugs.length} terpilih
                                </span>
                                <div className="h-4 w-px bg-primary/20" />
                                <div className="flex items-center gap-2">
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
                            enableMultiSelect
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
