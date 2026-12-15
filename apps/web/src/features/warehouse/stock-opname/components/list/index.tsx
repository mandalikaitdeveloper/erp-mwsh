import { useMemo, useState } from "react";
import { AlertTriangle, FilterX, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SelectFilter, type Option } from "@/components/ui/form/select";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { PERMISSIONS } from "@/shared/permissions";
import { useOpnameWarehouses } from "@/features/warehouse/stock-opname/use.opname-warehouses";
import type { StockOpnameStatusDTO } from "@erp/shared";
import { useStockOpnameQuery, useStockOpnameTableState } from "@/features/warehouse/stock-opname/use.stock-opname";
import { STOCK_OPNAME_STATUS_OPTIONS } from "@/features/warehouse/stock-opname/stock-opname.labels";
import { getStockOpnameListColumns } from "./columns";
import { StockOpnamePlanDialog } from "../plan-dialog";

export function StockOpnameList() {
    usePageTitle("Stock Opname");
    const [planOpen, setPlanOpen] = useState(false);

    const state = useStockOpnameTableState();
    const { data, meta, isLoading, isFetching, isError, refetch } = useStockOpnameQuery(state.queryParams);
    // STANDARD Warehouses plus "Gudang QC" (AC63).
    const { warehouses: standardWarehouses, isLoading: warehousesLoading, isError: warehousesError, refetch: refetchWarehouses } = useOpnameWarehouses(true);

    const warehouseOptions = useMemo<Option[]>(
        () => standardWarehouses.map((w) => ({ value: w.slug, label: w.name })),
        [standardWarehouses],
    );

    const statusOptions = useMemo<Option[]>(
        () => STOCK_OPNAME_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
        [],
    );

    const periodValue = useMemo(() => {
        if (!state.stockPeriod) return undefined;
        const [year, month] = state.stockPeriod.split("-").map(Number);
        return Number.isNaN(year) || Number.isNaN(month) ? undefined : { year, month };
    }, [state.stockPeriod]);

    const columns = useMemo(
        () =>
            getStockOpnameListColumns({
                sortBy: state.sortBy,
                sortOrder: state.sortOrder,
                onSort: state.onSort,
            }),
        [state.sortBy, state.sortOrder, state.onSort],
    );

    const showSkeleton = (isLoading || isFetching) && data.length === 0 && !meta;
    const noScopeWarehouses = !warehousesLoading && standardWarehouses.length === 0;
    const myTasksCount = meta?.view_counts?.my_tasks ?? 0;

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-primary">Stock Opname</h1>
                    <p className="text-sm text-muted-foreground">
                        Kelola rencana, perhitungan fisik, dan persetujuan stock opname gudang.
                    </p>
                </div>
                <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                    <Button onClick={() => setPlanOpen(true)} className="w-fit font-bold">
                        <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                        Rencanakan Opname
                    </Button>
                </Can>
            </div>

            <div role="tablist" aria-label="Filter tampilan stock opname" className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-border">
                <Button
                    type="button"
                    role="tab"
                    aria-selected={state.view === "my_tasks"}
                    variant="ghost"
                    className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-selected:border-primary aria-selected:text-primary"
                    onClick={() => state.setView("my_tasks")}
                >
                    Perlu Tindakan Saya ({myTasksCount})
                </Button>
                <Button
                    type="button"
                    role="tab"
                    aria-selected={!state.view}
                    variant="ghost"
                    className="h-10 shrink-0 rounded-none border-b-2 border-transparent px-3 text-muted-foreground aria-selected:border-primary aria-selected:text-primary"
                    onClick={() => state.setView(undefined)}
                >
                    {!state.view && meta ? `Semua (${meta.total})` : "Semua"}
                </Button>
            </div>

            <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:flex-wrap md:items-center">
                <InputGroup className="w-full bg-card md:w-64">
                    <InputGroupAddon>
                        <Search className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </InputGroupAddon>
                    <InputGroupInput
                        aria-label="Cari nomor"
                        placeholder="Cari nomor"
                        value={state.search}
                        onChange={(e) => state.setSearch(e.target.value)}
                        className="h-9 text-xs font-medium"
                    />
                </InputGroup>

                <SelectFilter
                    aria-label="Gudang"
                    placeholder="Semua gudang"
                    value={state.warehouse}
                    options={warehouseOptions}
                    isLoading={warehousesLoading}
                    canSearching
                    onChange={(v) => state.setWarehouse(String(v))}
                    onReset={() => state.setWarehouse(undefined)}
                    className="w-full md:w-52"
                />

                <SelectFilter
                    aria-label="Status"
                    placeholder="Semua status"
                    value={state.status}
                    options={statusOptions}
                    onChange={(v) => state.setStatus(String(v) as StockOpnameStatusDTO)}
                    onReset={() => state.setStatus(undefined)}
                    className="w-full md:w-48"
                />

                <div className="w-full md:w-44">
                    <MonthPicker
                        value={periodValue}
                        placeholder="Periode stok"
                        onChange={({ year, month }) =>
                            state.setStockPeriod(`${year}-${String(month).padStart(2, "0")}`)
                        }
                    />
                </div>

                {state.hasActiveFilters && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={state.resetFilters}
                        className="h-9 text-xs font-bold"
                    >
                        <FilterX className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Reset
                    </Button>
                )}
            </div>

            {warehousesError && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <AlertDescription className="flex items-center justify-between gap-2">
                        <span>Daftar gudang gagal dimuat. Gudang QC mungkin tidak tampil. Coba lagi.</span>
                        <Button variant="outline" size="xs" onClick={() => void refetchWarehouses()}>
                            Coba lagi
                        </Button>
                    </AlertDescription>
                </Alert>
            )}

            {isError ? (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <AlertTitle>Gagal memuat daftar stock opname</AlertTitle>
                    <AlertDescription className="flex items-center justify-between gap-2">
                        <span>Terjadi kesalahan saat mengambil data stock opname. Coba lagi.</span>
                        <Button variant="outline" size="xs" onClick={() => void refetch()}>
                            Coba lagi
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : showSkeleton ? (
                <TableSkeleton />
            ) : data.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-border bg-card py-14 px-4 text-center">
                    {state.hasActiveFilters ? (
                        <>
                            <p className="text-sm font-bold text-foreground">
                                Tidak ada stock opname yang cocok dengan filter
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Ubah kata kunci pencarian atau hapus filter untuk melihat daftar lainnya.
                            </p>
                            <Button variant="outline" size="sm" onClick={state.resetFilters}>
                                Reset filter
                            </Button>
                        </>
                    ) : state.view === "my_tasks" ? (
                        <p className="text-sm font-bold text-foreground">
                            Tidak ada stock opname yang menunggu tindakan Anda.
                        </p>
                    ) : noScopeWarehouses ? (
                        <>
                            <p className="text-sm font-bold text-foreground">
                                Tidak ada gudang dalam cakupan akses Anda
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Hubungi administrator untuk menambahkan cakupan gudang standar pada jabatan Anda.
                            </p>
                        </>
                    ) : (
                        <>
                            <p className="text-sm font-bold text-foreground">
                                Belum ada stock opname. Rencanakan opname pertama.
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Buat rencana stock opname untuk menjadwalkan perhitungan fisik gudang.
                            </p>
                            <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                                <Button size="sm" onClick={() => setPlanOpen(true)}>
                                    <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                                    Rencanakan Opname
                                </Button>
                            </Can>
                        </>
                    )}
                </div>
            ) : (
                <DataTable
                    tableId="warehouse-stock-opname-list"
                    columns={columns}
                    data={data}
                    page={meta?.page ?? state.queryParams.page ?? 1}
                    pageSize={meta?.take ?? state.queryParams.take ?? 25}
                    total={meta?.total ?? data.length}
                    onPageChange={state.setPage}
                    onPageSizeChange={state.setPageSize}
                    getRowId={(row) => row.slug}
                />
            )}

            <StockOpnamePlanDialog open={planOpen} onOpenChange={setPlanOpen} />
        </div>
    );
}
