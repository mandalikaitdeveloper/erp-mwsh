import { useMemo, useRef, useState, type ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { Package, Plus, Search, Trash2, X } from "lucide-react";
import { RM_REPORT_COLUMN_KEYS, type ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BulkOthersDialog } from "@/components/ui/dialog/bulk-others-dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { usePageTitle } from "@/components/providers/page-title";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";
import { RMBulkOthersFormSchema, RM_EXPORT_COLUMN_KEYS } from "../rm.schema";
import { useActionInventoryRM, useActionRMReport, useActionRMRole, useInventoryRMQuery, useInventoryRMTableState } from "../use.rm";
import { useRMSheetSync } from "../sheet/use.sheet";
import { RMColumns } from "./table/columns";
import { RMSheetSyncDrawer } from "./rm-sheet-sync-drawer";
import { RMToolbar } from "./rm-toolbar";
import { RMFilters } from "./rm-filters";
import { AddFgRoleDialog, type AddFgRoleItem } from "./rm-add-fg-role-dialog";
import { CreateRMDialog, EditRMDialog } from "./rm-form-dialog";
import { CreateRMBody } from "./form/create";
import { EditRMBody } from "./form/edit";

const RM_VIEWS = [
    { trash: false, label: "Daftar Utama" },
    { trash: true, label: "Sampah" },
] as const;

export function RMList() {
    usePageTitle("Daftar RM");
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
    const canDelete = has(PERMISSIONS.inventory.rmDelete);
    // IM6: the other role's keys gate the role actions. The server stays the authority.
    const canAddFgRole = has(PERMISSIONS.inventory.fgWrite);
    const canRemoveFgRole = has(PERMISSIONS.inventory.fgDelete);
    const [createOpen, setCreateOpen] = useState(false);
    const [editSlug, setEditSlug] = useState<string | null>(null);
    const editTriggerId = useRef<string | null>(null);
    const [roleItem, setRoleItem] = useState<AddFgRoleItem | null>(null);
    const roleTriggerId = useRef<string | null>(null);
    const [sheetOpen, setSheetOpen] = useState(false);
    const { rowSelection, onRowSelectionChange: setRowSelection } = selection;

    const { data, meta, isLoading, isFetching, isError, refetch } = useInventoryRMQuery(table.queryParams);
    const { changeStatus, softDelete, restore, hardDelete, clean, exportCsv, printAll, bulkForecast } = useActionInventoryRM();
    const { removeFgRole } = useActionRMRole();
    const sheetSync = useRMSheetSync();
    const setError = useSetAtom(errorAtom);

    const columns = useMemo(() => RMColumns({
        sortBy: table.sortBy,
        sortOrder: table.sortOrder,
        onSort: table.onSort,
        onEdit: canWrite ? (slug, triggerId) => {
            editTriggerId.current = triggerId;
            setEditSlug(slug);
        } : undefined,
        onStatus: canWrite ? (slug, status) => changeStatus.mutate({ slug, status }) : undefined,
        onAddFgRole: canAddFgRole ? ({ slug, sku, name }, triggerId) => {
            roleTriggerId.current = triggerId;
            setRoleItem({ slug, sku, name });
        } : undefined,
        onRemoveFgRole: canRemoveFgRole ? removeFgRole.mutateAsync : undefined,
        onDelete: canDelete ? softDelete.mutateAsync : undefined,
        onRestore: canDelete ? restore.mutateAsync : undefined,
        onHardDelete: canDelete ? hardDelete.mutateAsync : undefined,
        onResync: canWrite && !sheetSync.disabled ? sheetSync.resyncOne.mutateAsync : undefined,
        isTrashMode: table.isTrashMode,
    }), [
        table.sortBy, table.sortOrder, table.isTrashMode, table.onSort, canWrite, canDelete, canAddFgRole, canRemoveFgRole,
        changeStatus, removeFgRole.mutateAsync, softDelete.mutateAsync, restore.mutateAsync, hardDelete.mutateAsync,
        sheetSync.resyncOne.mutateAsync, sheetSync.disabled,
    ]);

    const hasSelected = !table.isTrashMode && selection.selectedCount > 0;
    const selectedMaterials = data.filter((row) => rowSelection[row.slug] && row.can_edit !== false);
    const firstOthersValue = selectedMaterials[0]?.is_others;
    const othersValue = selectedMaterials.some(({ is_others }) => is_others !== firstOthersValue)
        ? "mixed" : firstOthersValue;
    const hasFilters = Boolean(
        table.search || table.queryParams.search || table.queryParams.category_slug ||
        table.queryParams.unit_slug || table.queryParams.supplier_slug,
    );
    const emptyTitle = hasFilters ? "Bahan Baku Tidak Ditemukan"
        : table.isTrashMode ? "Sampah Bahan Baku Kosong" : "Belum Ada Bahan Baku";
    const emptyDescription = hasFilters ? "Ubah kata kunci atau atur ulang filter."
        : table.isTrashMode ? "Bahan baku yang dihapus akan muncul di sini."
        : "Bahan baku yang ditambahkan akan muncul di daftar ini.";

    const renderToolbar = (columnSettings?: ReactNode) => (
        <RMToolbar
            title={table.isTrashMode ? "Bahan Baku di Sampah" : "Bahan Baku"}
            total={meta?.total}
            selectedCount={selection.selectedCount}
            columnSettings={columnSettings}
            onClearSelection={selection.clearSelection}
            canManageData={canWrite}
            othersAction={canWrite && hasSelected && (
                <BulkOthersDialog
                    schema={RMBulkOthersFormSchema}
                    itemLabel="bahan baku"
                    selection={rowSelection}
                    slugs={selectedMaterials.map(({ slug }) => slug)}
                    selectedCount={selection.selectedCount}
                    currentValue={othersValue}
                    isPending={bulkForecast.isPending}
                    isFetching={isFetching}
                    onApply={(slugs, is_others) => bulkForecast.mutateAsync({ slugs, is_others })}
                />
            )}
            trashAction={table.isTrashMode && canDelete && (
                <ConfirmDialog
                    trigger={
                        <Button variant="outline" size="sm" className="text-destructive" disabled={clean.isPending}>
                            <Trash2 aria-hidden="true" /> Kosongkan Sampah
                        </Button>
                    }
                    title="Kosongkan Sampah Bahan Baku?"
                    description="Penghapusan permanen mencakup bahan baku di Sampah, termasuk bahan baku di luar hasil filter. Proses berhenti jika ada bahan baku yang masih dirujuk."
                    confirmLabel="Kosongkan Sampah"
                    variant="destructive"
                    onConfirm={async () => { await clean.mutateAsync(); }}
                />
            )}
            selectedReports={hasSelected && (
                <GenericReportActions scope="SELECTED" selectedCount={selection.selectedCount} isPending={report.isPending}
                    onCsv={() => void report.exportCsv(reportOptions("SELECTED"))}
                    onPrint={() => void report.printPdf(reportOptions("SELECTED"))} />
            )}
            onCsvReport={(query) => report.exportCsv(globalReportOptions(query))}
            onPrintReport={(query) => report.printPdf(globalReportOptions(query))}
            isReportPending={report.isPending}
            isFetching={isFetching}
            onRefresh={() => void refetch()}
            onSync={() => setSheetOpen(true)}
            printAll={printAll}
            exportCsv={exportCsv}
            queryParams={table.queryParams}
            onPopupBlocked={() => setError({ message: "Popup cetak diblokir. Izinkan popup untuk situs ini." })}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Daftar RM</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Kelola master bahan baku (RM) dan relasi multi-supplier.</p>
                </div>
                {canWrite && !table.isTrashMode && (
                    <Button size="sm" className="h-9" onClick={() => setCreateOpen(true)}>
                        <Plus aria-hidden="true" /> Tambah Bahan Baku
                    </Button>
                )}
            </header>

            <Card className="min-w-0 gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="gap-0 p-0">
                    <div role="group" aria-label="Tampilan Daftar Bahan Baku" className="flex flex-wrap items-center gap-1 border-b border-border px-3 pt-2 sm:px-4">
                        {RM_VIEWS.map(({ trash, label }) => (
                            <Button key={label} type="button" variant="ghost" aria-pressed={table.isTrashMode === trash}
                                className="h-10 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
                                onClick={() => { if (table.isTrashMode !== trash) void table.toggleTrashMode(); }}>
                                {label}
                            </Button>
                        ))}
                    </div>
                    <div role="group" aria-label="Cari dan Filter Bahan Baku"
                        className="grid grid-cols-2 items-start gap-2 border-b border-border p-3 sm:p-4 xl:grid-cols-[minmax(12rem,2fr)_repeat(3,minmax(7rem,1fr))_auto]">
                        <InputGroup className="col-span-2 min-w-0 rounded-md bg-card shadow-none xl:col-span-1">
                            <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
                            <InputGroupInput placeholder="Cari nama atau SKU bahan baku" aria-label="Cari nama atau SKU bahan baku"
                                value={table.search} className="h-9 text-sm" onChange={(event) => table.setSearch(event.target.value)} />
                            {table.search && (
                                <InputGroupAddon align="inline-end">
                                    <InputGroupButton size="icon-xs" aria-label="Hapus Kata Kunci" onClick={() => table.setSearch("")}>
                                        <X aria-hidden="true" className="size-4" />
                                    </InputGroupButton>
                                </InputGroupAddon>
                            )}
                        </InputGroup>
                        <RMFilters filters={table.queryParams} onChange={(filters) => void table.patch({ ...filters, page: 1 })} />
                        {hasFilters && (
                            <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={table.resetFilters}>
                                Atur Ulang
                            </Button>
                        )}
                    </div>
                </CardHeader>
                {/* Separate cell borders so the sticky header paints its own dividers. */}
                <CardContent className="min-w-0 space-y-3 px-3 pb-3 sm:px-4 sm:pb-4 [&_table]:border-separate [&_table]:border-spacing-0 [&_thead]:border-b-0">
                    {(isLoading || data.length === 0) && renderToolbar()}
                    {isError && (
                        <Alert variant="destructive" className="rounded-md">
                            <AlertTitle>{data.length > 0 ? "Daftar Bahan Baku Gagal Diperbarui" : "Daftar Bahan Baku Gagal Dimuat"}</AlertTitle>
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
                            onVisibleColumnIdsChange={setColumnIds}
                            renderToolbar={renderToolbar}
                            tableId={table.isTrashMode ? "rm-trash-table" : "rm-table"}
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            enableMultiSelect={!table.isTrashMode}
                            rowSelection={table.isTrashMode ? undefined : rowSelection}
                            onRowSelectionChange={table.isTrashMode ? undefined : setRowSelection}
                            getRowId={(row: ResponseRMDTO) => row.slug}
                        />
                    ) : !isError && (
                        <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-center">
                            <Package aria-hidden="true" className="size-6 text-muted-foreground" />
                            <h3 className="text-sm font-semibold text-foreground">{emptyTitle}</h3>
                            <p className="text-sm text-muted-foreground">{emptyDescription}</p>
                        </div>
                    )}
                </CardContent>
            </Card>

            <CreateRMDialog open={createOpen} onOpenChange={setCreateOpen}>
                <CreateRMBody onSuccess={() => setCreateOpen(false)} onCancel={() => setCreateOpen(false)} />
            </CreateRMDialog>
            <EditRMDialog open={!!editSlug} onOpenChange={(open) => !open && setEditSlug(null)}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    if (editTriggerId.current) {
                        document.getElementById(editTriggerId.current)?.focus({ preventScroll: true });
                        editTriggerId.current = null;
                    }
                }}>
                {editSlug && <EditRMBody slug={editSlug} onSuccess={() => setEditSlug(null)} onCancel={() => setEditSlug(null)} />}
            </EditRMDialog>
            <AddFgRoleDialog
                item={roleItem}
                onOpenChange={(open) => !open && setRoleItem(null)}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    if (roleTriggerId.current) {
                        document.getElementById(roleTriggerId.current)?.focus({ preventScroll: true });
                        roleTriggerId.current = null;
                    }
                }}
            />
            <RMSheetSyncDrawer open={sheetOpen} onOpenChange={setSheetOpen} />
        </div>
    );
}
