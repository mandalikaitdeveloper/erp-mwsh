import { FG_REPORT_COLUMN_KEYS } from "@erp/shared/inventory/fg/fg.schema";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import { Package, Search, Trash2, ToggleLeft, X } from "lucide-react";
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
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { formatNumber } from "@/lib/utils";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useInventoryFGQuery, useInventoryFGTableState, useActionInventoryFG, useActionFGReport } from "../use.fg";
import { FGColumns } from "./table/columns";
import { CreateFGDialog, EditFGDialog } from "./fg-form-dialog";
import { CreateFGBody } from "./form/create";
import { EditFGBody } from "./form/edit";
import { FGFilters } from "./fg-filters";
import { FGBulkStatusDialog } from "./fg-bulk-status-dialog";
import type { ResponseFGDTO } from "../fg.schema";

import { FGToolbar, FGCreateButton } from "./fg-toolbar";
import { FGSheetSyncDrawer } from "./fg-sheet-sync-drawer";
import { useFGSheetSync } from "../sheet/use.sheet";
import { errorAtom } from "@/shared/store";

const FG_VIEWS = [
    { value: "products", label: "Daftar Utama" },
    { value: "discontinued", label: "Discontinue" },
    { value: "trash", label: "Sampah" },
] as const;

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
    const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);

    const { data, meta, isLoading, isFetching, isError, refetch } = useInventoryFGQuery(table.queryParams);
    const { changeStatus, changeBulkStatus, remove, restore, clean, exportCsv, printAll, bulkForecast } = useActionInventoryFG();
    const sheetSync = useFGSheetSync();
    const setError = useSetAtom(errorAtom);
    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.inventory.fgWrite);
    const canDelete = has(PERMISSIONS.inventory.fgDelete);
    const canViewForecast = has(PERMISSIONS.inventory.fgForecastRead);

    const columns = useMemo(() =>
        FGColumns({
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
            onEdit: canWrite ? setEditSlug : undefined,
            onStatus: canWrite ? (slug, status) => changeStatus.mutate({ slug, status }) : undefined,
            onDelete: canDelete ? async (slug) => { await remove.mutateAsync(slug); } : undefined,
            onRestore: canWrite ? (slug) => restore.mutate(slug) : undefined,
            onResync: canWrite && !sheetSync.disabled ? (slug) => sheetSync.resyncOne.mutate(slug) : undefined,
            isTrashMode: table.isTrashMode,
            isRestoring: restore.isPending,
            isResyncing: sheetSync.resyncOne.isPending,
            canViewForecast,
        })
    , [table.sortBy, table.sortOrder, table.isTrashMode, table.onSort, canWrite, canDelete, changeStatus, remove, restore, sheetSync.resyncOne, sheetSync.disabled, canViewForecast]);

    const selectedSlugs = data.filter((row) => selection.selectedIds.includes(row.slug)).map((row) => row.slug);
    const hasSelected = selection.selectedCount > 0;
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

    return (
        <div className="flex w-full min-w-0 flex-col gap-5">
            <header className="sticky top-0 z-40 flex flex-col gap-3 bg-background sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Daftar Produk</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Kelola produk jadi dan pantau statusnya.</p>
                </div>
                <Can perm={PERMISSIONS.inventory.fgWrite}>
                    <FGCreateButton onCreate={() => setCreateOpen(true)} />
                </Can>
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
                                placeholder="Cari kode atau nama produk"
                                aria-label="Cari kode atau nama produk"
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

                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
                        <h2 className="text-sm font-semibold text-foreground">
                            {table.isTrashMode ? "Produk di Sampah" : table.isDiscontinueMode ? "Produk Discontinue" : "Produk"}
                            {!!meta?.total && (
                                <span className="ml-2 font-normal tabular-nums text-muted-foreground">({formatNumber(meta.total)})</span>
                            )}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2">
                            {table.isTrashMode && (
                                <Can perm={PERMISSIONS.inventory.fgDelete}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button variant="outline" size="sm" className="text-destructive" disabled={clean.isPending}>
                                                <Trash2 aria-hidden="true" /> Kosongkan Sampah
                                            </Button>
                                        }
                                        title="Kosongkan Sampah Produk?"
                                        description="Semua produk di sampah akan dihapus permanen."
                                        confirmLabel="Kosongkan Sampah"
                                        variant="destructive"
                                        onConfirm={async () => { await clean.mutateAsync(); }}
                                    />
                                </Can>
                            )}
                            <FGToolbar
                                onCsvReport={(query) => report.exportCsv(globalReportOptions(query))}
                                onPrintReport={(query) => report.printPdf(globalReportOptions(query))}
                                isReportPending={report.isPending}
                                isFetching={isFetching}
                                onRefresh={() => void refetch()}
                                printAll={printAll}
                                exportCsv={exportCsv}
                                queryParams={table.queryParams}
                                onSync={() => setSyncDrawerOpen(true)}
                                onPopupBlocked={() => setError({ message: "Popup cetak diblokir. Izinkan popup untuk situs ini." })}
                            />
                        </div>
                    </div>

                    {hasSelected && (
                        <div role="group" aria-label="Aksi Produk Terpilih" className="mx-3 mb-2 flex items-start justify-between gap-2 rounded-md border border-border bg-muted/60 px-3 py-2 sm:mx-4 sm:items-center">
                            <div className="flex min-w-0 flex-wrap items-center gap-3">
                                <span aria-live="polite" className="text-sm font-semibold tabular-nums text-foreground">
                                    {formatNumber(selection.selectedCount)} terpilih
                                </span>
                                <div aria-hidden="true" className="h-4 w-px bg-border" />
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
                                            className="h-8 text-xs font-bold text-foreground hover:bg-muted"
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
                                            {bulkForecast.isPending ? "Memproses..." : "Lepas Tanda Others"}
                                        </Button>
                                        <div aria-hidden="true" className="h-4 w-px bg-border" />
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
                                aria-label="Batalkan Pilihan"
                                onClick={selection.clearSelection}
                            >
                                <X className="size-4 text-muted-foreground" />
                            </Button>
                        </div>
                    )}
                </CardHeader>

                <CardContent className="space-y-3 px-3 pb-3 sm:px-4 sm:pb-4">
                    {isError && (
                        <Alert variant="destructive" className="rounded-md">
                            <AlertTitle>{data.length > 0 ? "Daftar Produk Gagal Diperbarui" : "Daftar Produk Gagal Dimuat"}</AlertTitle>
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
