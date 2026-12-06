import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ItemStockSalesImportStatusEnumSchema, type ItemStockSalesImportStatusDTO } from "@erp/shared/enums";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DateRangePickerFilter, type DateRangeFilterValue } from "@/components/ui/form/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { PERMISSIONS } from "@/shared/permissions";
import type { OutletItemStockSearch } from "../../outlet/outlet-state";
import { useOutletItemStockOptions } from "../../outlet/use.outlet";
import { OUTLET_SALES_STATUS_LABEL } from "../outlet-sales.labels";
import { toOutletSalesImportQuery } from "../outlet-sales-state";
import { useOutletSalesImportList } from "../use.outlet-sales";
import { getOutletSalesImportColumns } from "./outlet-sales-columns";

// The sentinel of "Semua". A slug and a status never hold "*" (L335).
const ALL = "*";
const STATUSES = ItemStockSalesImportStatusEnumSchema.options;
const columns = getOutletSalesImportColumns();

interface OutletSalesTabProps {
    search: OutletItemStockSearch;
    onSearchChange: (patch: Partial<OutletItemStockSearch>) => void;
}

function FilterSelect({ label, value, onChange, children }: { label: string; value: string | undefined; onChange: (value: string | undefined) => void; children: React.ReactNode }) {
    return (
        <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? undefined : next)}>
            <SelectTrigger aria-label={label} className="h-9 w-full bg-card sm:w-48">
                <SelectValue placeholder={label} />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={ALL}>Semua</SelectItem>
                {children}
            </SelectContent>
        </Select>
    );
}

/** The two empty cases of the tab (ui.md S7g → States). */
function SalesEmptyState({ filtered }: { filtered: boolean }) {
    return (
        <div className="flex flex-col items-center gap-1 py-10 text-center">
            <p className="text-sm font-semibold text-foreground">{filtered ? "Tidak ada impor yang cocok. Ubah filter." : "Belum ada impor penjualan."}</p>
        </div>
    );
}

/**
 * The tab Impor Penjualan: "Riwayat Impor Penjualan" as a list report, newest sales date first (ui.md S7g; BR96). One toolbar
 * holds "Impor Penjualan", the one primary action, only with the import key. A row opens the import page. The list is paged (ADR 0026).
 */
export function OutletSalesTab({ search, onSearchChange }: OutletSalesTabProps) {
    const list = useOutletSalesImportList(toOutletSalesImportQuery(search));
    const outlets = useOutletItemStockOptions({ take: 100 });
    // A range needs both ends to filter. The first pick waits here; the URL gets the range when it is complete or cleared.
    const [draft, setDraft] = useState<DateRangeFilterValue | null>(null);
    const range = draft ?? { from: search.sales_date_from, to: search.sales_date_to };
    const changeRange = (next: DateRangeFilterValue) => {
        if (next.from && next.to) {
            setDraft(null);
            onSearchChange({ sales_date_from: next.from, sales_date_to: next.to, page: 1 });
        } else if (!next.from && !next.to) {
            setDraft(null);
            onSearchChange({ sales_date_from: undefined, sales_date_to: undefined, page: 1 });
        } else {
            setDraft(next);
        }
    };

    const rows = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const hasFilters = Boolean(search.sales_date_from || search.sales_date_to || search.outlet || search.status);
    const toolbar = () => (
        <ListReportToolbar
            entityLabel="Impor Penjualan"
            title="Impor penjualan"
            total={total}
            selectedCount={0}
            // The slot of the direct buttons holds the primary action: it sits next to "Muat Ulang" as in the wireframe.
            reports={(
                <Can perm={PERMISSIONS.outlet.itemStockSalesImport}>
                    <Button asChild size="sm">
                        {/* The wizard route `sales-import/new` comes with T16. Until then the typed link names the dynamic route with the slug "new": the same URL, and
                            the static route wins once it exists. No hover preload: it would read an import named "new". */}
                        <Link to="/outlet/item-stock/sales-import/$slug" params={{ slug: "new" }} preload={false}>Impor Penjualan</Link>
                    </Button>
                </Can>
            )}
            showTableTools
            reloadLabel="Muat Ulang Daftar"
            onClearSelection={() => undefined}
            isFetching={list.isFetching}
            onRefresh={() => void list.refetch()}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <div role="group" aria-label="Filter Impor Penjualan" className="flex flex-wrap items-center gap-2">
                <DateRangePickerFilter from={range.from} to={range.to} autoClose={false} placeholder="Tanggal Penjualan" className="w-full sm:w-72" onChange={changeRange} />
                <FilterSelect label="Outlet" value={search.outlet} onChange={(outlet) => onSearchChange({ outlet, page: 1 })}>
                    {(outlets.data ?? []).map((outlet) => <SelectItem key={outlet.slug} value={outlet.slug}>{outlet.name}</SelectItem>)}
                </FilterSelect>
                <FilterSelect label="Status" value={search.status} onChange={(status) => onSearchChange({ status: STATUSES.find((item) => item === status), page: 1 })}>
                    {STATUSES.map((status: ItemStockSalesImportStatusDTO) => <SelectItem key={status} value={status}>{OUTLET_SALES_STATUS_LABEL[status]}</SelectItem>)}
                </FilterSelect>
            </div>

            {list.isError && (
                <Alert variant="destructive" className="rounded-md">
                    <AlertTitle>Riwayat impor penjualan gagal dimuat. Coba lagi.</AlertTitle>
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
                    tableId="item-stock-outlet-sales-import"
                    renderToolbar={toolbar}
                    columns={columns}
                    data={rows}
                    page={search.page}
                    pageSize={search.take}
                    total={total}
                    onPageChange={(page) => onSearchChange({ page })}
                    onPageSizeChange={(take) => onSearchChange({ take, page: 1 })}
                    virtualize={false}
                    getRowId={(row) => row.slug}
                />
            ) : (
                // Without rows the table is not rendered: its own empty row would repeat the empty state (DS-G06).
                <>
                    {toolbar()}
                    {!list.isError && <SalesEmptyState filtered={hasFilters} />}
                </>
            )}
        </div>
    );
}
