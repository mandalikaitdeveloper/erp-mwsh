import { RM_EXPORT_COLUMN_KEYS } from "../rm.schema";
import { RM_REPORT_COLUMN_KEYS } from "@erp/shared/inventory/rm/rm.schema";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { useActionRMReport } from "../use.rm";
import { useMemo, useState } from "react";
import {
    Plus,
    Search,
    Trash2,
    Eraser,
    X,
    ToggleLeft,
} from "lucide-react";
import { useSetAtom } from "jotai";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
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
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";
import { useRMSheetSync } from "../sheet/use.sheet";
import { RMColumns } from "./table/columns";
import { RMSheetSyncDrawer } from "./rm-sheet-sync-drawer";
import { RMToolbar } from "./rm-toolbar";
import { RMFilterDialog } from "./rm-filter-dialog";
import { CreateRMDialog, EditRMDialog } from "./rm-form-dialog";
import { CreateRMBody } from "./form/create";
import { EditRMBody } from "./form/edit";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

export function RMList() {
    usePageTitle("Raw Materials");
    const table = useInventoryRMTableState();
    const user = useAtomValue(currentUserAtom);
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: "inventory.rm", query: Object.fromEntries(Object.entries(table.queryParams).filter(([key]) => key !== "visibleColumns")) });
    const report = useActionRMReport();
    const [columnIds, setColumnIds] = useState<string[]>([...RM_REPORT_COLUMN_KEYS]);
    const preparedBy = user ? { fullName: `${user.profile.first_name} ${user.profile.last_name ?? ""}`.trim(), position: user.position?.name ?? "", division: user.division?.name ?? "" } : undefined;
    const reportOptions = (scope: "ALL" | "SELECTED") => ({ scope, query: table.queryParams, columnIds, selectedIds: selection.selectedIds, preparedBy });
    const globalReportOptions = (query: typeof table.queryParams) => ({ ...reportOptions("ALL"), query,
        columnIds: query.visibleColumns === undefined ? [...RM_EXPORT_COLUMN_KEYS] : query.visibleColumns.split(",") });

    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.inventory.rmWrite);
    const [createOpen, setCreateOpen] = useState(false);
    const [editSlug, setEditSlug] = useState<string | null>(null);
    const [sheetOpen, setSheetOpen] = useState(false);
    const { rowSelection, onRowSelectionChange: setRowSelection } = selection;

    const { data, meta, isLoading, isFetching, refetch } = useInventoryRMQuery(
        table.queryParams,
    );
    const { softDelete, restore, hardDelete, clean, exportCsv, printAll, bulkForecast } = useActionInventoryRM();
    const sheetSync = useRMSheetSync();
    const setError = useSetAtom(errorAtom);

    const selectedSlugs = data.filter((row) => selection.selectedIds.includes(row.slug)).map((row) => row.slug);
    const hasSelected = selection.selectedCount > 0;

    const { options: unitOptions } = useUnitSelector();
    const { options: categoryOptions } = useRMCategorySelector();
    const { suppliers: readableSuppliers } = useReadableSupplierOptions();
    const supplierOptions = useMemo(
        () => readableSuppliers.map((s) => ({ value: s.slug, label: s.name })),
        [readableSuppliers],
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
        <div className="flex w-full min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Raw Materials</h1>
                    <p className="text-sm text-muted-foreground">Kelola master bahan baku (RM) dan relasi multi-supplier.</p>
                </div>
                <Can perm={PERMISSIONS.inventory.rmWrite}>
                    <Button size="sm" className="h-9 w-full font-bold sm:w-auto" onClick={() => setCreateOpen(true)}>
                        <Plus className="size-4" />Tambah RM
                    </Button>
                </Can>
            </div>

            <Card className="min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="space-y-3 border-b border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                            <InputGroup className="min-w-0 flex-1 bg-card shadow-none sm:w-72 sm:flex-none lg:w-80">
                                <InputGroupAddon><Search className="size-4 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput placeholder="Cari nama atau barcode..." aria-label="Cari nama atau barcode RM" value={table.search} className="h-9 text-xs font-medium" onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            {meta?.total !== undefined && <span className="shrink-0 whitespace-nowrap rounded-md bg-muted px-2 py-1 text-[11px] text-muted-foreground"><span className="font-bold text-foreground">{meta.total}</span> hasil</span>}
                        </div>
                        <RMToolbar
                            onCsvReport={(query) => report.exportCsv(globalReportOptions(query))}
                            onPrintReport={(query) => report.printPdf(globalReportOptions(query))}
                            isReportPending={report.isPending}
                            filter={<RMFilterDialog
                                category_slug={table.queryParams.category_slug}
                                unit_slug={table.queryParams.unit_slug}
                                supplier_slug={table.queryParams.supplier_slug}
                                categoryOptions={categoryOptions}
                                unitOptions={unitOptions}
                                supplierOptions={supplierOptions}
                                activeCount={activeFilterCount}
                                isLoading={isLoading}
                                onApply={(filters) => { table.setPage(1); table.patch(filters); }}
                                onReset={() => table.resetFilters()}
                            />}
                            isFetching={isFetching}
                            onRefresh={() => void refetch()}
                            onSync={() => setSheetOpen(true)}
                            printAll={printAll}
                            exportCsv={exportCsv}
                            queryParams={table.queryParams}
                            onPopupBlocked={() => setError({ message: "Popup print diblokir browser. Izinkan popup untuk situs ini." })}
                        >
                            <Button variant={table.isTrashMode ? "default" : "outline"} size="sm" onClick={table.toggleTrashMode} className={cn("h-9 text-xs font-medium shadow-none", table.isTrashMode ? "border-destructive/25 bg-destructive text-destructive-foreground hover:bg-destructive/90" : "text-muted-foreground")}>
                                <Trash2 className="size-3.5" />{table.isTrashMode ? "Lihat Aktif" : "Trash"}
                            </Button>
                        </RMToolbar>
                        {table.isTrashMode && <Can perm={PERMISSIONS.inventory.rmDelete}>
                            <ConfirmDialog
                                trigger={<Button variant="outline" size="sm" disabled={clean.isPending} className="h-9 border-destructive/25 text-xs font-bold text-destructive hover:bg-destructive/10"><Eraser className="size-3.5" />{clean.isPending ? "Membersihkan..." : "Bersihkan Trash"}</Button>}
                                title="Bersihkan Trash"
                                description="Hapus permanen SEMUA raw material di trash? Tindakan ini tidak bisa dibatalkan."
                                confirmLabel="Ya, Bersihkan"
                                variant="destructive"
                                onConfirm={() => clean.mutate()}
                            />
                        </Can>}
                    </div>
                </CardHeader>
                <CardContent className="min-w-0 p-3">
                    {hasSelected && (
                        <div className="flex items-start justify-between gap-2 p-3 mb-4 bg-primary/5 border border-primary/20 rounded-md animate-in fade-in slide-in-from-top-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-3">
                                <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">
                                    {selection.selectedCount} terpilih
                                </span>
                                <div className="h-4 w-px bg-primary/20" />
                                <div className="flex flex-wrap items-center gap-2">
                                    <Can perm={PERMISSIONS.inventory.rmWrite}>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-success hover:bg-success/10"
                                        disabled={bulkForecast.isPending || selectedSlugs.length === 0}
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: true })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Tandai Others"}
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs font-bold text-foreground hover:bg-muted"
                                        disabled={bulkForecast.isPending || selectedSlugs.length === 0}
                                        onClick={() => bulkForecast.mutate({ slugs: selectedSlugs, is_others: false })}
                                    >
                                        <ToggleLeft className="h-3.5 w-3.5 mr-1.5" />
                                        {bulkForecast.isPending ? "Memproses..." : "Batal Others"}
                                    </Button>
                                    <div className="h-4 w-px bg-primary/20" />
                                    </Can>
                                    <GenericReportActions scope="SELECTED" selectedCount={selection.selectedCount} isPending={report.isPending}
                                        onCsv={() => void report.exportCsv(reportOptions("SELECTED"))}
                                        onPrint={() => void report.printPdf(reportOptions("SELECTED"))} />
                                </div>
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="size-8 shrink-0 p-0"
                                aria-label="Batal pilih"
                                onClick={selection.clearSelection}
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
                            onVisibleColumnIdsChange={setColumnIds}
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
