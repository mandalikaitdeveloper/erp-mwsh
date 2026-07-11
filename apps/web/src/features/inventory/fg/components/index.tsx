import { useMemo, useState } from "react";
import {
    Plus,
    Upload,
    Search,
    Trash2,
    X,
    Printer,
    Download,
    RefreshCw,
    MoreHorizontal,
    FileSpreadsheet,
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
import { PERMISSIONS } from "@/shared/permissions";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { useInventoryFGQuery, useInventoryFGTableState, useActionInventoryFG } from "../use.fg";
import { FGColumns } from "./table/columns";
import { CreateFGDialog, EditFGDialog } from "./fg-form-dialog";
import { CreateFGBody } from "./form/create";
import { EditFGBody } from "./form/edit";
import { FGFilterDialog } from "./fg-filter-dialog";
import type { ResponseFGDTO } from "../fg.schema";

import { FGSheetLinkButton } from "./fg-sheet-link-button";
import { FGSheetSyncDrawer } from "./fg-sheet-sync-drawer";
import { useFGSheetSync } from "../sheet/use.sheet";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { printFGList } from "./fg-print";

export function FGList() {
    usePageTitle("Finished Goods");
    const table = useInventoryFGTableState();
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [createOpen, setCreateOpen] = useState(false);
    const [editSlug, setEditSlug] = useState<string | null>(null);
    const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);

    const { data, meta, isLoading, isFetching, refetch } = useInventoryFGQuery(table.queryParams);
    const { changeStatus, remove, restore, clean, exportCsv, printAll } = useActionInventoryFG();
    const sheetSync = useFGSheetSync();
    const setError = useSetAtom(errorAtom);

    const columns = useMemo(() =>
        FGColumns({
            ...table,
            onEdit: setEditSlug,
            onStatus: (slug, status) => changeStatus.mutate({ slug, status }),
            onDelete: (slug) => remove.mutate(slug),
            onRestore: (slug) => restore.mutate(slug),
            onResync: (slug) => sheetSync.resyncOne.mutate(slug),
            resyncDisabled: sheetSync.disabled,
            isTrashMode: table.isTrashMode
        })
    , [table.sortBy, table.sortOrder, table.isTrashMode, table.onSort, changeStatus, remove, restore, sheetSync.resyncOne, sheetSync.disabled]);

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
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <div className="flex items-center gap-2 border-r pr-2 border-border mr-1">
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" size="sm" className="font-bold border-border">
                                        <FileSpreadsheet className="h-4 w-4 mr-2" /> Sync Sheet
                                        <MoreHorizontal className="h-3.5 w-3.5 ml-1 opacity-50" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                    <DropdownMenuLabel className="text-[10px] font-black uppercase text-muted-foreground">Google Sheet Sync</DropdownMenuLabel>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem asChild>
                                        <FGSheetLinkButton asMenuItem />
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => setSyncDrawerOpen(true)} className="cursor-pointer">
                                        <RefreshCw className="h-4 w-4 mr-2" /> Sync Issues
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </Can>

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
                    <Button variant="outline" size="sm" className="font-bold border-border" asChild>
                        <Link to="/inventory/fg/import" className="flex items-center">
                            <Upload className="h-4 w-4 mr-2" /> Import
                        </Link>
                    </Button>
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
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
                    <div className="flex flex-col xl:flex-row gap-3 justify-between items-stretch xl:items-center bg-slate-50/50 p-4 rounded-md border border-slate-100">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-white">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-slate-400" />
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

                            <div className="flex items-center gap-2 ml-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9 font-bold border-border"
                                    disabled={printAll.isPending}
                                    onClick={() =>
                                        printAll.mutate(table.queryParams, {
                                            onSuccess: (rows) => {
                                                const ok = printFGList(
                                                    rows,
                                                    `Daftar Finished Goods (${rows.length} item)`,
                                                );
                                                if (!ok) {
                                                    setError({
                                                        message:
                                                            "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                                                    });
                                                }
                                            },
                                        })
                                    }
                                >
                                    <Printer className="h-4 w-4 mr-2" />
                                    {printAll.isPending ? "Memuat..." : "Print PDF"}
                                </Button>
                                <Can perm={PERMISSIONS.inventory.fgRead}>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-9 font-bold border-border"
                                        disabled={exportCsv.isPending}
                                        onClick={() => exportCsv.mutate(table.queryParams)}
                                    >
                                        <Download className="h-4 w-4 mr-2" />
                                        {exportCsv.isPending ? "Mengekspor..." : "Export CSV"}
                                    </Button>
                                </Can>
                            </div>
                            {meta?.total !== undefined && (
                                <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-slate-700">{meta.total}</span> hasil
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
                                        ? "bg-rose-600 hover:bg-rose-700 text-white border-rose-600"
                                        : "bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200",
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
                                        className="h-8 text-xs font-bold text-blue-700 hover:bg-blue-50"
                                        onClick={() => {
                                            const selectedRows = data.filter((r) =>
                                                selectedSlugs.includes(r.slug),
                                            );
                                            const ok = printFGList(
                                                selectedRows,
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
