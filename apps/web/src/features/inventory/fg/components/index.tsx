import { FG_REPORT_COLUMN_KEYS } from "@erp/shared/inventory/fg/fg.schema";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Package, Search, Trash2, X } from "lucide-react";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { usePageTitle } from "@/components/providers/page-title";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { BulkOthersDialog } from "@/components/ui/dialog/bulk-others-dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useInventoryFGQuery, useInventoryFGTableState, useActionInventoryFG, useActionFGReport, useActionFGRole } from "../use.fg";
import { FGColumns } from "./table/columns";
import { CreateFGDialog, EditFGDialog } from "./fg-form-dialog";
import { AddRmRoleDialog, type AddRmRoleItem } from "./fg-add-rm-role-dialog";
import { FgSuppliersDialog, type FgSuppliersItem } from "../supplier/components/fg-suppliers-dialog";
import { CreateFGBody } from "./form/create";
import { EditFGBody } from "./form/edit";
import { FGFilters } from "./fg-filters";
import { FGBulkStatusDialog } from "./fg-bulk-status-dialog";
import { FGBulkOthersFormSchema, type ResponseFGDTO } from "../fg.schema";

import { FGToolbar, FGCreateButton } from "./fg-toolbar";
import { FGSheetSyncDrawer } from "./fg-sheet-sync-drawer";
import { useFGSheetSync } from "../sheet/use.sheet";
import { errorAtom } from "@/shared/store";

const FG_VIEWS = [
    { value: "products", label: "Daftar Utama" },
    { value: "discontinued", label: "Discontinue" },
    { value: "trash", label: "Sampah" },
] as const;

// SKU and Nama identify the row: they stay in view when the table scrolls sideways.
const FG_DEFAULT_PINNING = { left: ["sku", "name"], right: [] };

export function FGList() {
    usePageTitle("Daftar Produk");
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
    const editTriggerId = useRef<string | null>(null);
    const [roleItem, setRoleItem] = useState<AddRmRoleItem | null>(null);
    const roleTriggerId = useRef<string | null>(null);
    const [suppliersItem, setSuppliersItem] = useState<FgSuppliersItem | null>(null);
    const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
    const [isManuallyRefreshing, setIsManuallyRefreshing] = useState(false);

    const { data, meta, isLoading, isFetching, isError, refetch } = useInventoryFGQuery(table.queryParams);
    const { changeStatus, changeBulkStatus, remove, restore, clean, exportCsv, printAll, bulkForecast } = useActionInventoryFG();
    const { removeRmRole } = useActionFGRole();
    const sheetSync = useFGSheetSync();
    const setError = useSetAtom(errorAtom);
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.inventory.fgWrite);
    const canDelete = has(PERMISSIONS.inventory.fgDelete);
    // ui.md: the role actions need the RM keys. The server checks the other keys of a dual-role item.
    const canAddRmRole = has(PERMISSIONS.inventory.rmWrite);
    const canRemoveRmRole = has(PERMISSIONS.inventory.rmDelete);
    const canViewForecast = has(PERMISSIONS.inventory.fgForecastRead);

    async function refreshList() {
        setIsManuallyRefreshing(true);
        try {
            await refetch();
        } finally {
            setIsManuallyRefreshing(false);
        }
    }

    const columns = useMemo(() =>
        FGColumns({
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
            onEdit: canWrite ? (slug, triggerId) => {
                editTriggerId.current = triggerId;
                setEditSlug(slug);
            } : undefined,
            onStatus: canWrite ? (slug, status) => changeStatus.mutate({ slug, status }) : undefined,
            onAddRmRole: canAddRmRole ? ({ slug, sku, name }, triggerId) => {
                roleTriggerId.current = triggerId;
                setRoleItem({ slug, sku, name });
            } : undefined,
            // IM26: Supplier & Harga of an FG-only item needs the FG write key (the row action hides it for a dual-role item).
            onSuppliers: canWrite ? ({ slug, sku, name }) => setSuppliersItem({ slug, sku, name }) : undefined,
            onRemoveRmRole: canRemoveRmRole ? async (slug: string) => { await removeRmRole.mutateAsync(slug); } : undefined,
            onDelete: canDelete ? async (slug: string) => { await remove.mutateAsync({ slug }); } : undefined,
            // api.md: FG restore needs the delete key, like Trash.
            onRestore: canDelete ? restore.mutateAsync : undefined,
            onResync: canWrite && !sheetSync.disabled ? (slug) => sheetSync.resyncOne.mutate(slug) : undefined,
            isTrashMode: table.isTrashMode,
            isRestoring: restore.isPending,
            isResyncing: sheetSync.resyncOne.isPending,
            canViewForecast,
        })
    , [table.sortBy, table.sortOrder, table.isTrashMode, table.onSort, canWrite, canDelete, canAddRmRole, canRemoveRmRole, changeStatus, remove, restore, removeRmRole, sheetSync.resyncOne, sheetSync.disabled, canViewForecast]);

    const selectedProducts = data.filter((row) => rowSelection[row.slug]);
    const hasProducts = data.length > 0 || (meta?.total ?? 0) > 0;
    const firstOthersValue = selectedProducts[0]?.is_others;
    const othersValue = selectedProducts.some(({ is_others }) => is_others !== firstOthersValue)
        ? "mixed"
        : firstOthersValue;
    const hasSelected = !table.isTrashMode && selection.selectedCount > 0;
    const hasFilters = Boolean(
        table.search || table.queryParams.search || table.queryParams.gender ||
        table.queryParams.category_slug || table.queryParams.size !== undefined ||
        (!table.isDiscontinueMode && table.queryParams.status),
    );
    const emptyTitle = hasFilters ? "Produk Tidak Ditemukan"
        : table.isTrashMode ? "Sampah Produk Kosong"
        : table.isDiscontinueMode ? "Belum Ada Produk Discontinue" : "Belum Ada Produk";
    const emptyDescription = hasFilters ? "Ubah kata kunci atau atur ulang filter."
        : table.isTrashMode ? "Produk yang dihapus akan muncul di sini."
        : table.isDiscontinueMode ? "Produk berstatus Discontinue akan muncul di sini."
        : "Produk yang ditambahkan akan muncul di daftar ini.";

    const renderToolbar = (columnSettings?: ReactNode) => (
        <FGToolbar
            title={table.isTrashMode ? "Produk di Sampah" : table.isDiscontinueMode ? "Produk Discontinue" : "Produk"}
            total={meta?.total}
            selectedCount={selection.selectedCount}
            columnSettings={columnSettings}
            onClearSelection={selection.clearSelection}
            canManageData={canWrite}
            othersAction={canWrite && hasSelected && (
                <BulkOthersDialog
                    schema={FGBulkOthersFormSchema}
                    itemLabel="produk"
                    selection={rowSelection}
                    slugs={selectedProducts.map(({ slug }) => slug)}
                    selectedCount={selection.selectedCount}
                    currentValue={othersValue}
                    isPending={bulkForecast.isPending}
                    isFetching={isFetching && !meta}
                    onApply={(slugs, is_others) => bulkForecast.mutateAsync({ slugs, is_others })}
                />
            )}
            statusAction={canWrite && hasSelected && (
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
            trashAction={table.isTrashMode && canDelete && (
                <ConfirmDialog
                    trigger={
                        <Button variant="outline" size="sm" className="text-destructive" disabled={clean.isPending}>
                            <Trash2 aria-hidden="true" /> Kosongkan Sampah
                        </Button>
                    }
                    title="Kosongkan Sampah Produk?"
                    description="Penghapusan permanen mencakup produk di Sampah, termasuk produk di luar hasil filter. Produk dengan forecast Finalized atau riwayat pergerakan stok tetap disimpan."
                    confirmLabel="Kosongkan Sampah"
                    variant="destructive"
                    onConfirm={async () => { await clean.mutateAsync(); }}
                />
            )}
            selectedReports={hasSelected && (
                <GenericReportActions
                    scope="SELECTED"
                    selectedCount={selection.selectedCount}
                    isPending={report.isPending}
                    onCsv={() => void report.exportCsv(reportOptions("SELECTED"))}
                    onPrint={() => void report.printPdf(reportOptions("SELECTED"))}
                />
            )}
            onCsvReport={(query) => report.exportCsv(globalReportOptions(query))}
            onPrintReport={(query) => report.printPdf(globalReportOptions(query))}
            isReportPending={report.isPending}
            isFetching={isLoading || isManuallyRefreshing}
            onRefresh={() => void refreshList()}
            printAll={printAll}
            exportCsv={exportCsv}
            queryParams={table.queryParams}
            onSync={() => setSyncDrawerOpen(true)}
            onPopupBlocked={() => setError({ message: "Popup cetak diblokir. Izinkan popup untuk situs ini." })}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Daftar Produk</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Kelola produk jadi dan pantau statusnya.</p>
                </div>
                {!table.isTrashMode && (
                    <Can perm={PERMISSIONS.inventory.fgWrite}>
                        <FGCreateButton onCreate={() => setCreateOpen(true)} />
                    </Can>
                )}
            </header>

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="gap-0 p-0">
                    <div role="group" aria-label="Tampilan Daftar Produk" className="flex flex-wrap items-center gap-1 border-b border-border px-3 pt-2 sm:px-4">
                        {FG_VIEWS.map(({ value, label }) => (
                            <Button
                                key={value}
                                type="button"
                                variant="ghost"
                                aria-pressed={table.view === value}
                                className="h-10 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
                                onClick={() => table.setView(value)}
                            >
                                {label}
                            </Button>
                        ))}
                    </div>
                    <div role="group" aria-label="Cari dan Filter Produk" className="grid grid-cols-2 items-start gap-2 border-b border-border p-3 sm:grid-cols-[minmax(12rem,2fr)_repeat(2,minmax(7rem,1fr))] sm:p-4 xl:grid-cols-[minmax(12rem,2fr)_repeat(4,minmax(7rem,1fr))_auto]">
                        <InputGroup className="col-span-2 min-w-0 rounded-md bg-card shadow-none sm:col-span-1">
                            <InputGroupAddon>
                                <Search aria-hidden="true" className="size-4 text-muted-foreground" />
                            </InputGroupAddon>
                            <InputGroupInput
                                placeholder="Cari SKU atau nama produk"
                                aria-label="Cari SKU atau nama produk"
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
                        <FGFilters
                            gender={table.queryParams.gender}
                            status={table.queryParams.status}
                            category_slug={table.queryParams.category_slug}
                            size={table.queryParams.size}
                            showStatus={!table.isDiscontinueMode}
                            isTrashMode={table.isTrashMode}
                            onChange={(filters) => void table.patch({ ...filters, page: 1 })}
                        />
                        {hasFilters && (
                            <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={table.resetFilters}>
                                Atur Ulang
                            </Button>
                        )}
                    </div>

                </CardHeader>

                {/* Separate cell borders so the sticky header paints its own dividers. */}
                <CardContent className="space-y-3 px-3 pb-3 sm:px-4 sm:pb-4 [&_table]:border-separate [&_table]:border-spacing-0 [&_thead]:border-b-0">
                    {(isLoading || !hasProducts) && renderToolbar()}
                    {isError && (
                        <Alert variant="destructive" className="rounded-md">
                            <AlertTitle>{hasProducts ? "Daftar Produk Gagal Diperbarui" : "Daftar Produk Gagal Dimuat"}</AlertTitle>
                            <AlertDescription>
                                <p>Periksa koneksi, lalu muat ulang daftar.</p>
                                <Button variant="outline" size="sm" disabled={isFetching || isManuallyRefreshing} onClick={() => void refreshList()}>Muat Ulang Daftar</Button>
                            </AlertDescription>
                        </Alert>
                    )}
                    {isLoading ? (
                        <TableSkeleton />
                    ) : hasProducts ? (
                        <DataTable
                            onVisibleColumnIdsChange={setColumnIds}
                            renderToolbar={renderToolbar}
                            tableId={table.isTrashMode ? "fg-trash-table" : "fg-table"}
                            defaultPinning={FG_DEFAULT_PINNING}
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
                            getRowId={(row: ResponseFGDTO) => row.slug}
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

            <CreateFGDialog open={createOpen} onOpenChange={setCreateOpen}>
                <CreateFGBody onSuccess={() => setCreateOpen(false)} onCancel={() => setCreateOpen(false)} />
            </CreateFGDialog>

            <EditFGDialog
                id={editSlug}
                open={!!editSlug}
                onOpenChange={(open) => !open && setEditSlug(null)}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    if (editTriggerId.current) {
                        document.getElementById(editTriggerId.current)?.focus({ preventScroll: true });
                        editTriggerId.current = null;
                    }
                }}
            >
                {editSlug && (
                    <EditFGBody
                        slug={editSlug}
                        onSuccess={() => setEditSlug(null)}
                        onCancel={() => setEditSlug(null)}
                    />
                )}
            </EditFGDialog>

            <AddRmRoleDialog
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

            {/* Mounted only while open: its query hooks stay idle for every other FG list render. */}
            {suppliersItem && <FgSuppliersDialog item={suppliersItem} onOpenChange={(open) => !open && setSuppliersItem(null)} />}

            <FGSheetSyncDrawer open={syncDrawerOpen} onOpenChange={setSyncDrawerOpen} />
        </div>
    );
}
