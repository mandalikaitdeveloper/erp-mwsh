import { useMemo, useState } from "react";
import {
    Plus,
    Upload,
    Search,
    Trash2,
    RefreshCw,
    Eraser,
    FileSpreadsheet,
    Printer,
    X,
    ToggleLeft,
} from "lucide-react";
import type { RowSelectionState } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { getSelectedIds } from "@/components/ui/table/export";
import { cn } from "@/lib/utils";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import {
    useInventoryRMQuery,
    useInventoryRMTableState,
    useActionInventoryRM,
} from "../use.rm";
import { useUnitSelector } from "@/features/master/unit/use.unit-picker";
import { useRMCategorySelector } from "@/features/master/rm-category/use.rm-category";
import { useSupplierQuery } from "@/features/suppliers/use.supplier";
import { useRMSheetSync } from "../sheet/use.sheet";
import { RMColumns } from "./table/columns";
import { RMSheetSyncDrawer } from "./rm-sheet-sync-drawer";
import { RMExportButton } from "./rm-export-button";
import { RMPrintButton } from "./rm-print-button";
import { RMFilterDialog } from "./rm-filter-dialog";
import { CreateRMDialog, EditRMDialog } from "./rm-form-dialog";
import { CreateRMBody } from "./form/create";
import { EditRMBody } from "./form/edit";
import { printRMList, rowsFromResponseRM } from "./rm-print";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

export function RMList() {
    usePageTitle("Raw Materials");
    const table = useInventoryRMTableState();
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.inventory.rmWrite);
    const [createOpen, setCreateOpen] = useState(false);
    const [editSlug, setEditSlug] = useState<string | null>(null);
    const [sheetOpen, setSheetOpen] = useState(false);
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

    const { data, meta, isLoading, isFetching, refetch } = useInventoryRMQuery(
        table.queryParams,
    );
    const { softDelete, restore, hardDelete, clean, exportCsv, printAll, bulkForecast } = useActionInventoryRM();
    const sheetSync = useRMSheetSync();
    const setError = useSetAtom(errorAtom);

    const selectedSlugs = getSelectedIds(rowSelection);
    const hasSelected = selectedSlugs.length > 0;

    const { options: unitOptions } = useUnitSelector();
    const { options: categoryOptions } = useRMCategorySelector();
    const { data: supplierList } = useSupplierQuery({ take: 100 });
    const supplierOptions = useMemo(
        () => supplierList.map((s) => ({ value: s.slug, label: s.name })),
        [supplierList],
    );

    const columns = useMemo(
        () =>
            RMColumns({
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
                onEdit: setEditSlug,
                onDelete: (slug) => softDelete.mutate(slug),
                onRestore: (slug) => restore.mutate(slug),
                onHardDelete: (slug) => hardDelete.mutate(slug),
                onResync: (slug) => sheetSync.resyncOne.mutate(slug),
                canSync: canWrite,
                syncDisabled: sheetSync.disabled,
                isTrashMode: table.isTrashMode,
            }),
        // Depend on the stable `.mutate` refs, not the mutation result objects
        // (whose identity changes on every isPending/isSuccess transition and
        // would needlessly recompute columns + re-render the table mid-action).
        [
            table.sortBy,
            table.sortOrder,
            table.isTrashMode,
            table.onSort,
            softDelete.mutate,
            restore.mutate,
            hardDelete.mutate,
            sheetSync.resyncOne.mutate,
            sheetSync.disabled,
            canWrite,
        ],
    );

    const isTableLoading = isLoading || isFetching;
    const activeFilterCount = [
        table.queryParams.category_slug,
        table.queryParams.unit_slug,
        table.queryParams.supplier_slug,
    ].filter((v) => v !== undefined && v !== null && v !== "").length;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Raw Materials
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Kelola master bahan baku (RM) dan relasi multi-supplier.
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
                        Refresh
                    </Button>
                    <RMPrintButton
                        printAll={printAll}
                        queryParams={table.queryParams}
                        onPopupBlocked={() =>
                            setError({
                                message: "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                            })
                        }
                    />
                    <Can perm={PERMISSIONS.inventory.rmRead}>
                        <RMExportButton exportCsv={exportCsv} queryParams={table.queryParams} />
                    </Can>
                    <Can perm={PERMISSIONS.inventory.rmWrite}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="font-bold border-border text-warning"
                            onClick={() => setSheetOpen(true)}
                        >
                            <FileSpreadsheet className="h-4 w-4 mr-2" /> Sync Sheet
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.inventory.rmWrite}>
                        <Button variant="outline" size="sm" className="font-bold border-border" asChild>
                            <Link to="/inventory/rm/import" className="flex items-center">
                                <Upload className="h-4 w-4 mr-2" /> Import
                            </Link>
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.inventory.rmWrite}>
                        <Button
                            size="sm"
                            className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                            onClick={() => setCreateOpen(true)}
                        >
                            <Plus className="h-4 w-4 mr-2" /> Tambah RM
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
                                    placeholder="Cari nama atau barcode..."
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>
                            <RMFilterDialog
                                category_slug={table.queryParams.category_slug}
                                unit_slug={table.queryParams.unit_slug}
                                supplier_slug={table.queryParams.supplier_slug}
                                categoryOptions={categoryOptions}
                                unitOptions={unitOptions}
                                supplierOptions={supplierOptions}
                                activeCount={activeFilterCount}
                                isLoading={isLoading}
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
                                <Can perm={PERMISSIONS.inventory.rmDelete}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="h-9 font-bold border-destructive/25 bg-destructive/10 text-destructive hover:bg-destructive/10 shadow-none"
                                            >
                                                <Eraser className="h-4 w-4 mr-2" /> Bersihkan Trash
                                            </Button>
                                        }
                                        title="Bersihkan Trash"
                                        description="Hapus permanen SEMUA raw material di trash? Tindakan ini tidak bisa dibatalkan."
                                        confirmLabel="Ya, Bersihkan"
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
                    {hasSelected && (
                        <div className="flex items-center justify-between p-3 mb-4 bg-primary/5 border border-primary/20 rounded-md animate-in fade-in slide-in-from-top-1">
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
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_can_forecast: true })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Aktifkan Forecast"}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-foreground hover:bg-muted"
                                        disabled={bulkForecast.isPending}
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_can_forecast: false })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Nonaktifkan Forecast"}
                                    </Button>
                                    <div className="h-4 w-px bg-primary/20" />
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-info hover:bg-info/10"
                                        onClick={() => {
                                            const selectedRows = data.filter((r) => selectedSlugs.includes(r.slug));
                                            const { columns, rows } = rowsFromResponseRM(selectedRows);
                                            const ok = printRMList(columns, rows, `Daftar Raw Material (${selectedRows.length} item)`);
                                            if (!ok) {
                                                setError({ message: "Popup print diblokir browser. Izinkan popup untuk situs ini." });
                                            }
                                        }}
                                    >
                                        <Printer className="h-3.5 w-3.5 mr-1.5" /> Cetak PDF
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
                    {isTableLoading ? (
                        <div className="p-6">
                            <TableSkeleton />
                        </div>
                    ) : (
                        <DataTable
                            tableId="rm-table"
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
                            getRowId={(row: ResponseRMDTO) => row.slug}
                        />
                    )}
                </CardContent>
            </Card>

            <CreateRMDialog open={createOpen} onOpenChange={setCreateOpen}>
                <CreateRMBody
                    onSuccess={() => setCreateOpen(false)}
                    onCancel={() => setCreateOpen(false)}
                />
            </CreateRMDialog>

            <EditRMDialog
                open={!!editSlug}
                onOpenChange={(open) => !open && setEditSlug(null)}
            >
                {editSlug && (
                    <EditRMBody
                        slug={editSlug}
                        onSuccess={() => setEditSlug(null)}
                        onCancel={() => setEditSlug(null)}
                    />
                )}
            </EditRMDialog>

            <RMSheetSyncDrawer open={sheetOpen} onOpenChange={setSheetOpen} />
        </div>
    );
}
