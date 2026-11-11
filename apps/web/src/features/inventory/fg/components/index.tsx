import { FG_REPORT_COLUMN_KEYS } from "@erp/shared/inventory/fg/fg.schema";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { useActionFGReport } from "../use.fg";
import { useMemo, useState } from "react";
import {
    Search,
    Trash2,
    X,
    ToggleLeft,
    Ban,
} from "lucide-react";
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
import { useInventoryFGQuery, useInventoryFGTableState, useActionInventoryFG } from "../use.fg";
import { FGColumns } from "./table/columns";
import { CreateFGDialog, EditFGDialog } from "./fg-form-dialog";
import { CreateFGBody } from "./form/create";
import { EditFGBody } from "./form/edit";
import { FGFilterDialog } from "./fg-filter-dialog";
import { FGBulkStatusDialog } from "./fg-bulk-status-dialog";
import type { ResponseFGDTO } from "../fg.schema";

import { FGToolbar, FGCreateButton } from "./fg-toolbar";
import { FGSheetSyncDrawer } from "./fg-sheet-sync-drawer";
import { useFGSheetSync } from "../sheet/use.sheet";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";

export function FGList() {
    usePageTitle("Finished Goods");
    const table = useInventoryFGTableState();
    const user = useAtomValue(currentUserAtom);
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: "inventory.fg", query: Object.fromEntries(Object.entries(table.queryParams).filter(([key]) => key !== "visibleColumns")) });
    const report = useActionFGReport();
    const [columnIds, setColumnIds] = useState<string[]>([...FG_REPORT_COLUMN_KEYS]);
    const preparedBy = user ? { fullName: `${user.profile.first_name} ${user.profile.last_name ?? ""}`.trim(), position: user.position?.name ?? "", division: user.division?.name ?? "" } : undefined;
    const reportOptions = (scope: "ALL" | "SELECTED") => ({ scope, query: table.queryParams, columnIds, selectedIds: selection.selectedIds, preparedBy });
    const globalReportOptions = (query: typeof table.queryParams) => ({ ...reportOptions("ALL"), query,
        columnIds: query.visibleColumns === undefined ? [...FG_REPORT_COLUMN_KEYS] : query.visibleColumns.split(",") });

    const { rowSelection, onRowSelectionChange: setRowSelection } = selection;
    const [createOpen, setCreateOpen] = useState(false);
    const [editSlug, setEditSlug] = useState<string | null>(null);
    const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);

    const { data, meta, isLoading, isFetching, refetch } = useInventoryFGQuery(table.queryParams);
    const { changeStatus, changeBulkStatus, remove, restore, clean, exportCsv, printAll, bulkForecast } = useActionInventoryFG();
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

    const selectedSlugs = data.filter((row) => selection.selectedIds.includes(row.slug)).map((row) => row.slug);
    const hasSelected = selection.selectedCount > 0;
    // Skeleton only on a first load; a background refetch after invalidation keeps the rows (spinner on Refresh).
    const isTableLoading = isLoading;

    const activeFilterCount = [
        table.queryParams.gender,
        table.queryParams.status,
        table.queryParams.category_slug,
        table.queryParams.size,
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

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="space-y-3 border-b border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto">
                          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
                            <InputGroup className="min-w-0 flex-1 rounded-md bg-card shadow-none sm:w-72 sm:flex-none lg:w-80">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-muted-foreground" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    placeholder="Cari kode atau nama produk..."
                                    aria-label="Cari kode atau nama produk"
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>
                            {meta?.total !== undefined && (
                                <span className="shrink-0 whitespace-nowrap rounded-md bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">
                                    <span className="font-bold text-foreground">{meta.total}</span> hasil
                                </span>
                            )}
                          </div>

                        </div>

                        <FGToolbar
                            onCsvReport={(query) => report.exportCsv(globalReportOptions(query))}
                            onPrintReport={(query) => report.printPdf(globalReportOptions(query))}
                            isReportPending={report.isPending}
                            filter={<FGFilterDialog
                                gender={table.queryParams.gender}
                                status={table.queryParams.status}
                                category_slug={table.queryParams.category_slug}
                                size={table.queryParams.size}
                                activeCount={activeFilterCount}
                                onApply={(filters) => table.patch({ ...filters, page: 1 })}
                                onReset={() => table.resetFilters()}
                            />}
                            isFetching={isFetching}
                            onRefresh={() => void refetch()}
                            printAll={printAll}
                            exportCsv={exportCsv}
                            queryParams={table.queryParams}
                            onSync={() => setSyncDrawerOpen(true)}
                            onPopupBlocked={() => setError({ message: "Popup print diblokir browser. Izinkan popup untuk situs ini." })}
                        >
                            <Button
                                variant={table.isTrashMode ? "default" : "outline"}
                                size="sm"
                                onClick={table.toggleTrashMode}
                                className={cn(
                                    "h-9 gap-2 px-2 text-xs font-medium shadow-none",
                                    table.isTrashMode
                                        ? "bg-destructive hover:bg-destructive text-destructive-foreground border-destructive/25"
                                        : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                                )}
                            >
                                <Trash2 className="size-3.5 shrink-0" />
                                {table.isTrashMode ? "Lihat Aktif" : "Trash"}
                            </Button>
                            <Button
                                variant={table.isDiscontinueMode ? "default" : "outline"}
                                size="sm"
                                onClick={table.toggleDiscontinueMode}
                                aria-pressed={table.isDiscontinueMode}
                                className={cn(
                                    "h-9 gap-2 px-2 text-xs font-medium shadow-none",
                                    table.isDiscontinueMode
                                        ? "bg-warning hover:bg-warning text-warning-foreground border-warning/25"
                                        : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                                )}
                            >
                                <Ban className="size-3.5 shrink-0" />
                                {table.isDiscontinueMode ? "Lihat Semua" : "Discontinue"}
                            </Button>
                        </FGToolbar>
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
                    </div>

                    {hasSelected && (
                        <div className="flex items-start justify-between gap-2 p-3 bg-primary/5 sm:items-center border border-primary/20 rounded-md animate-in fade-in slide-in-from-top-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-3">
                                <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">
                                    {selection.selectedCount} terpilih
                                </span>
                                <div className="h-4 w-px bg-primary/20" />
                                <div className="flex flex-wrap items-center gap-2">
                                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                                        {!table.isTrashMode && (
                                            <FGBulkStatusDialog
                                                selection={rowSelection}
                                                slugs={selection.selectedIds}
                                                isPending={changeBulkStatus.isPending}
                                                onApply={changeBulkStatus.mutateAsync}
                                                onApplied={selection.clearSelectionIfCurrent}
                                                onRemoveBlockers={(slugs) => {
                                                    const blocked = new Set(slugs);
                                                    setRowSelection((current) => Object.fromEntries(
                                                        Object.entries(current).filter(([slug]) => !blocked.has(slug)),
                                                    ));
                                                }}
                                            />
                                        )}
                                    </Can>
                                    <Can perm={PERMISSIONS.inventory.fgWrite}>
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
                                className="h-8 w-8 shrink-0 p-0"
                                aria-label="Batal pilih"
                                onClick={selection.clearSelection}
                            >
                                <X className="h-4 w-4 text-primary" />
                            </Button>
                        </div>
                    )}
                </CardHeader>

                <CardContent className="p-3">
                    {isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            onVisibleColumnIdsChange={setColumnIds}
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
