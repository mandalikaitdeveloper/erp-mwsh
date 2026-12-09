import { SUPPLIER_REPORT_COLUMN_KEYS } from "@erp/shared/suppliers/supplier.schema";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
import { GenericReportActions } from "@/components/ui/table/report-actions";
import { useActionFragranceReport } from "../use.fragrance";
import { useMemo, useState } from "react";
import { useSetAtom } from "jotai";
import { Plus, Search, FilterX, Trash2, RefreshCw, Upload, FileSpreadsheet } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { errorAtom } from "@/shared/store";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { RouteError } from "@/components/route-error";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Can } from "@/components/auth/can";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";

import {
    useFragranceQuery,
    useFragranceTableState,
    useFragranceActions,
} from "../use.fragrance";
import { useFragranceSheetSync } from "../sheet/use.sheet";
import { FragranceColumns } from "./table/columns";
import { FragranceSheetSyncDrawer } from "./fragrance-sheet-sync-drawer";
import { FragranceFormDialog } from "./fragrance-form-dialog";
import { SupplierExportButton } from "@/features/suppliers/components/supplier-export-button";
import { SupplierPrintButton } from "@/features/suppliers/components/supplier-print-button";
import type { ResponseFragranceDTO } from "../fragrance.schema";

export function FragranceList() {
    usePageTitle("Supplier Fragrance");
    const table = useFragranceTableState();
    const user = useAtomValue(currentUserAtom);
    const selection = useTableReportSelection({ actor: user?.id ?? null, dataset: "suppliers.fragrance", query: Object.fromEntries(Object.entries(table.queryParams).filter(([key]) => key !== "visibleColumns")) });
    const report = useActionFragranceReport();
    const [columnIds, setColumnIds] = useState<string[]>([...SUPPLIER_REPORT_COLUMN_KEYS]);
    const preparedBy = user ? { fullName: `${user.profile.first_name} ${user.profile.last_name ?? ""}`.trim(), position: user.position?.name ?? "", division: user.division?.name ?? "" } : undefined;
    const reportOptions = (scope: "ALL" | "SELECTED") => ({ scope, query: table.queryParams, columnIds, selectedIds: selection.selectedIds, preparedBy });
    const globalReportOptions = (query: typeof table.queryParams) => ({ ...reportOptions("ALL"), query,
        columnIds: query.visibleColumns === undefined ? [...SUPPLIER_REPORT_COLUMN_KEYS] : query.visibleColumns.split(",") });

    const { has } = usePermissions();
    const canWrite = has(PERMISSIONS.supplier.fragranceUpdate);
    const canDelete = has(PERMISSIONS.supplier.fragranceDelete);
    const canRestore = has(PERMISSIONS.supplier.fragranceRestore);

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<ResponseFragranceDTO | null>(null);
    const [sheetOpen, setSheetOpen] = useState(false);
    const setError = useSetAtom(errorAtom);

    const { data, meta, isLoading, isFetching, isError, refetch } = useFragranceQuery(table.queryParams);
    const { remove, restore, clean, exportCsv, printAll } = useFragranceActions();
    const sheetSync = useFragranceSheetSync();

    const columns = useMemo(
        () =>
            FragranceColumns({
                sortBy: table.sortBy,
                sortOrder: table.sortOrder,
                onSort: table.onSort,
                onEdit: setEditing,
                onDelete: (slug) => remove.mutate(slug),
                onRestore: (slug) => restore.mutate(slug),
                onResync: (slug) => sheetSync.resyncOne.mutate(slug),
                isTrashMode: table.isTrashMode,
                canWrite,
                canDelete,
                canRestore,
                syncDisabled: sheetSync.disabled,
            }),
        [
            table.sortBy,
            table.sortOrder,
            table.onSort,
            table.isTrashMode,
            remove,
            restore,
            sheetSync.resyncOne,
            sheetSync.disabled,
            canWrite,
            canDelete,
            canRestore,
        ],
    );

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Supplier Fragrance
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Kelola master data supplier bahan fragrance.
                    </p>
                </div>
                {(!table.isTrashMode || isError) && (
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
                        {!table.isTrashMode && (
                            <>
                                <Can perm={PERMISSIONS.supplier.fragranceRead}>
                                    <SupplierExportButton onReport={(query) => report.exportCsv(globalReportOptions(query))} isReportPending={report.isPending} exportCsv={exportCsv} queryParams={table.queryParams} />
                                </Can>
                                <Can perm={PERMISSIONS.supplier.fragranceRead}>
                                    <SupplierPrintButton
                                        onReport={(query) => report.printPdf(globalReportOptions(query))}
                                        isReportPending={report.isPending}
                                        printAll={printAll}
                                        queryParams={table.queryParams}
                                        title="Daftar Supplier Fragrance"
                                        onNoData={() =>
                                            setError({
                                                message: "Tidak ada data supplier fragrance untuk dicetak. Sesuaikan filter pencarian.",
                                            })
                                        }
                                        onPopupBlocked={() =>
                                            setError({
                                                message: "Popup print diblokir browser. Izinkan popup untuk situs ini.",
                                            })
                                        }
                                    />
                                </Can>
                                <Can perm={PERMISSIONS.supplier.fragranceUpdate}>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="font-bold border-border text-warning"
                                        onClick={() => setSheetOpen(true)}
                                    >
                                        <FileSpreadsheet className="h-4 w-4 mr-2" /> Sync Sheet
                                    </Button>
                                </Can>
                                <Can perm={PERMISSIONS.supplier.fragranceCreate}>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="font-bold border-border"
                                        asChild
                                    >
                                        <Link to="/suppliers/fragrance/import">
                                            <Upload className="h-4 w-4 mr-2" /> Import
                                        </Link>
                                    </Button>
                                </Can>
                                <Can perm={PERMISSIONS.supplier.fragranceCreate}>
                                    <Button
                                        size="sm"
                                        className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                                        onClick={() => setCreateOpen(true)}
                                    >
                                        <Plus className="h-4 w-4 mr-2" /> Tambah Fragrance
                                    </Button>
                                </Can>
                            </>
                        )}
                    </div>
                )}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 space-y-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between bg-muted/50 p-4 rounded-md border border-border">
                        <div className="flex flex-1 flex-col md:flex-row items-stretch md:items-center gap-2 min-w-0">
                            <InputGroup className="w-full md:w-72 bg-card">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-muted-foreground" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    placeholder="Cari nama, kode, atau negara..."
                                    value={table.search}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => table.setSearch(e.target.value)}
                                />
                            </InputGroup>
                            {table.search && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={table.resetFilters}
                                    className="h-9 px-3 font-bold text-muted-foreground hover:text-foreground"
                                >
                                    <FilterX className="h-4 w-4 mr-2" /> Reset
                                </Button>
                            )}
                            {meta?.total !== undefined && (
                                <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap md:ml-2">
                                    <span className="font-bold text-foreground">{meta.total}</span> hasil
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-2 justify-end shrink-0">
                            {table.isTrashMode && (
                                <Can perm={PERMISSIONS.supplier.fragranceDelete}>
                                    <ConfirmDialog
                                        trigger={
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled={clean.isPending}
                                                className="h-9 font-bold border-destructive/30 text-destructive hover:bg-destructive/10 shadow-none"
                                            >
                                                <Trash2 className="h-4 w-4 mr-2" />
                                                {clean.isPending ? "Mengosongkan..." : "Kosongkan Sampah"}
                                            </Button>
                                        }
                                        title="Kosongkan Sampah Supplier Fragrance?"
                                        description="Penghapusan permanen mencakup supplier fragrance di Sampah, termasuk di luar hasil filter. Data yang dihapus tidak bisa dipulihkan."
                                        confirmLabel="Kosongkan Sampah"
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
                    {isError ? (
                        <RouteError error={new Error("Gagal memuat data supplier fragrance. Silakan coba lagi.")} reset={() => void refetch()} />
                    ) : isTableLoading ? (
                        <div className="p-6">
                            <TableSkeleton />
                        </div>
                    ) : (
                        <DataTable
                            renderToolbar={table.isTrashMode ? () => null : undefined}
                            onVisibleColumnIdsChange={setColumnIds}
                            tableId={table.isTrashMode ? "fragrance-trash-table" : "fragrance-table"}
                            columns={columns}
                            data={data}
                            page={table.queryParams.page || 1}
                            pageSize={table.queryParams.take || 25}
                            total={meta?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            enableMultiSelect={!table.isTrashMode}
                            rowSelection={table.isTrashMode ? undefined : selection.rowSelection}
                            onRowSelectionChange={table.isTrashMode ? undefined : selection.onRowSelectionChange}
                            selectedCount={table.isTrashMode ? 0 : selection.selectedCount}
                            renderSelectedActions={() => <GenericReportActions onClear={selection.clearSelection} scope="SELECTED" selectedCount={selection.selectedCount} isPending={report.isPending}
                                onCsv={() => void report.exportCsv(reportOptions("SELECTED"))}
                                onPrint={() => void report.printPdf(reportOptions("SELECTED"))} />}
                            getRowId={(row: ResponseFragranceDTO) => row.slug}
                        />
                    )}
                </CardContent>
            </Card>

            <FragranceFormDialog open={createOpen} onOpenChange={setCreateOpen} />
            <FragranceFormDialog
                open={editing !== null}
                fragrance={editing}
                onOpenChange={(open) => !open && setEditing(null)}
            />
            <FragranceSheetSyncDrawer open={sheetOpen} onOpenChange={setSheetOpen} />
        </div>
    );
}
