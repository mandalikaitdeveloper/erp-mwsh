import { Can } from "@/components/auth/can";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { ReportButtons } from "@/components/ui/table/report-buttons";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseItemStockOutletItemDTO } from "@erp/shared/warehouse/stock/outlet/outlet.schema";
import { StockFilterRow } from "@/features/warehouse/stock/stock/components/stock-filter-dialog";
import { outletReportFiltersOf, toOutletListQuery, type OutletItemStockSearch } from "../outlet-state";
import { useActionOutletReport, useOutletItemStockList, useOutletItemStockOptions, useOutletItemStockTableState } from "../use.outlet";
import { getOutletDaftarColumns } from "./outlet-columns";

// The sentinel of "Semua". A slug never holds "*", so no outlet equals it (L335).
const ALL_OUTLETS = "*";

interface OutletDaftarProps {
    search: OutletItemStockSearch;
    onSearchChange: (patch: Partial<OutletItemStockSearch>) => void;
    onAdjust: (row: ResponseItemStockOutletItemDTO) => void;
    onChangeCondition: (row: ResponseItemStockOutletItemDTO) => void;
}

/** The "CSV" and "Print PDF" buttons. They report every row of the filter (BR36, BR84). Hidden without the read key. */
function OutletReportButtons({ search }: { search: OutletItemStockSearch }) {
    const report = useActionOutletReport();
    const filters = outletReportFiltersOf(search);
    return (
        <Can perm={PERMISSIONS.outlet.itemStockRead}>
            <ReportButtons selectedCount={0} isPending={report.isPending} onCsv={() => void report.exportCsv(filters)} onPrint={() => void report.printPdf(filters)} />
        </Can>
    );
}

/** The two empty cases of the list (ui.md S7f → States). */
function OutletEmptyState({ filtered }: { filtered: boolean }) {
    return (
        <div className="flex flex-col items-center gap-1 py-10 text-center">
            <p className="text-sm font-semibold text-foreground">
                {filtered ? "Tidak ada item yang cocok. Ubah pencarian atau filter." : "Belum ada stok item di outlet."}
            </p>
        </div>
    );
}

/** The Daftar tab: one row per outlet and FG item with a balance (BR84). Search, the select "Outlet", the toolbar, and the paged table. */
export function OutletDaftar({ search, onSearchChange, onAdjust, onChangeCondition }: OutletDaftarProps) {
    const { has } = usePermissions();
    const list = useOutletItemStockList(toOutletListQuery(search));
    const outlets = useOutletItemStockOptions({ take: 100 });
    const table = useOutletItemStockTableState(search, onSearchChange);

    const rows = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const hasFilters = Boolean(search.search) || Boolean(search.outlet);
    // The keys are a UX gate. The API refuses an action without its key (FS01).
    const columns = getOutletDaftarColumns({
        onAdjust: has(PERMISSIONS.outlet.itemStockWrite) ? onAdjust : undefined,
        onChangeCondition: has(PERMISSIONS.outlet.itemStockReturn) ? onChangeCondition : undefined,
    });
    const toolbar = () => (
        <ListReportToolbar
            entityLabel="Item FG di Outlet"
            title="Item FG di outlet"
            total={total}
            selectedCount={0}
            reports={<OutletReportButtons search={search} />}
            showTableTools
            reloadLabel="Muat Ulang Daftar"
            onClearSelection={() => undefined}
            isFetching={list.isFetching}
            onRefresh={() => void list.refetch()}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <StockFilterRow search={table.search} onSearchChange={table.setSearch}>
                <Select value={search.outlet ?? ALL_OUTLETS} onValueChange={(value) => onSearchChange({ outlet: value === ALL_OUTLETS ? undefined : value, page: 1 })}>
                    <SelectTrigger aria-label="Outlet" className="h-9 w-full bg-card sm:w-56">
                        <SelectValue placeholder="Outlet" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL_OUTLETS}>Semua</SelectItem>
                        {(outlets.data ?? []).map((outlet) => (
                            <SelectItem key={outlet.slug} value={outlet.slug}>{outlet.name}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </StockFilterRow>

            {list.isError && (
                <Alert variant="destructive" className="rounded-md">
                    <AlertTitle>Stok item outlet gagal dimuat. Coba lagi.</AlertTitle>
                    <AlertDescription>
                        <p>Periksa koneksi, lalu coba lagi.</p>
                        <Button type="button" variant="outline" size="sm" disabled={list.isFetching} onClick={() => void list.refetch()}>Muat ulang</Button>
                    </AlertDescription>
                </Alert>
            )}
            {list.isLoading ? (
                <TableSkeleton />
            ) : rows.length > 0 ? (
                <DataTable
                    tableId="item-stock-outlet-daftar"
                    renderToolbar={toolbar}
                    columns={columns}
                    data={rows}
                    page={search.page}
                    pageSize={search.take}
                    total={total}
                    onPageChange={(page) => onSearchChange({ page })}
                    onPageSizeChange={(take) => onSearchChange({ take, page: 1 })}
                    virtualize={false}
                    getRowId={(row: ResponseItemStockOutletItemDTO) => `${row.outlet.slug}:${row.item.id}`}
                />
            ) : (
                // Without rows the table is not rendered: its own empty row would repeat the empty state (DS-G06).
                <>
                    {toolbar()}
                    {!list.isError && <OutletEmptyState filtered={hasFilters} />}
                </>
            )}
        </div>
    );
}
