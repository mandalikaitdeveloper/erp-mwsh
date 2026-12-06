import { Search, X } from "lucide-react";
import type { ResponseItemStockSalesImportOutletDTO } from "@erp/shared/warehouse/item-stock/outlet-sales/outlet-sales.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { toOutletSalesLinesQuery, type OutletSalesLinesSearch } from "../outlet-sales-state";
import { useOutletSalesImportLines, useOutletSalesLinesTableState } from "../use.outlet-sales";
import { getOutletSalesLineColumns } from "./outlet-sales-columns";

// The sentinel of "Semua". A slug never holds "*" (L335).
const ALL = "*";
const SEARCH_LABEL = "Cari SKU atau nama";
const columns = getOutletSalesLineColumns();

interface OutletSalesLinesProps {
    slug: string;
    /** The outlets of the import: the filter lists only them. */
    outlets: readonly ResponseItemStockSalesImportOutletDTO[];
    search: OutletSalesLinesSearch;
    onSearchChange: (patch: Partial<OutletSalesLinesSearch>) => void;
}

/** The section "Baris" of the import page: a paged table with a search and an "Outlet" filter (ui.md S7g). */
export function OutletSalesLines({ slug, outlets, search, onSearchChange }: OutletSalesLinesProps) {
    const lines = useOutletSalesImportLines(slug, toOutletSalesLinesQuery(search));
    const table = useOutletSalesLinesTableState(search, onSearchChange);
    const rows = lines.data?.items ?? [];
    const total = lines.data?.total ?? 0;
    const toolbar = () => (
        <ListReportToolbar
            entityLabel="Baris"
            title="Baris"
            total={total}
            selectedCount={0}
            showTableTools
            reloadLabel="Muat Ulang Baris"
            onClearSelection={() => undefined}
            isFetching={lines.isFetching}
            onRefresh={() => void lines.refetch()}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <div role="group" aria-label="Cari dan Filter Baris" className="flex flex-wrap items-center gap-2">
                <InputGroup className="w-full min-w-0 rounded-md bg-card shadow-none sm:max-w-md">
                    <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
                    <InputGroupInput placeholder={SEARCH_LABEL} aria-label={SEARCH_LABEL} value={table.search} className="h-9 text-sm" onChange={(event) => table.setSearch(event.target.value)} />
                    {table.search && (
                        <InputGroupAddon align="inline-end">
                            <InputGroupButton size="icon-xs" aria-label="Kosongkan Pencarian" onClick={() => table.setSearch("")}>
                                <X aria-hidden="true" className="size-4" />
                            </InputGroupButton>
                        </InputGroupAddon>
                    )}
                </InputGroup>
                <Select value={search.outlet ?? ALL} onValueChange={(next) => onSearchChange({ outlet: next === ALL ? undefined : next, page: 1 })}>
                    <SelectTrigger aria-label="Outlet" className="h-9 w-full bg-card sm:w-48"><SelectValue placeholder="Outlet" /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Semua</SelectItem>
                        {outlets.map((outlet) => <SelectItem key={outlet.slug} value={outlet.slug}>{outlet.name}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>

            {lines.isError && (
                <Alert variant="destructive" className="rounded-md">
                    <AlertTitle>Baris impor gagal dimuat. Coba lagi.</AlertTitle>
                    <AlertDescription>
                        <Button type="button" variant="outline" size="sm" disabled={lines.isFetching} onClick={() => void lines.refetch()}>Muat ulang</Button>
                    </AlertDescription>
                </Alert>
            )}
            {lines.isLoading ? (
                <TableSkeleton />
            ) : rows.length > 0 ? (
                <DataTable
                    tableId="item-stock-outlet-sales-lines"
                    renderToolbar={toolbar}
                    columns={columns}
                    data={rows}
                    page={search.page}
                    pageSize={search.take}
                    total={total}
                    onPageChange={(page) => onSearchChange({ page })}
                    onPageSizeChange={(take) => onSearchChange({ take, page: 1 })}
                    virtualize={false}
                    getRowId={(row) => `${row.outlet.slug}:${row.item.id}`}
                />
            ) : (
                // Without rows the table is not rendered: its own empty row would repeat the empty state (DS-G06).
                <>
                    {toolbar()}
                    {!lines.isError && <p className="py-10 text-center text-sm font-semibold text-foreground">Tidak ada baris yang cocok.</p>}
                </>
            )}
        </div>
    );
}
