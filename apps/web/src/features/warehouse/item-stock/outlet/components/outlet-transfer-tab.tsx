import { Link } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { STOCK_TRANSFER_STATUS_GROUPS, type StockTransferStatusGroupEnumDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { transferStatusGroupLabels } from "@/features/warehouse/transfer/transfer.labels";
import { useTransferList } from "@/features/warehouse/transfer/use.transfer";
import { toOutletTransferQuery, type OutletItemStockSearch } from "../outlet-state";
import { OUTLET_DIRECTION_LABELS, type OutletTransferDirection } from "../outlet-transfer-view";
import { useOutletItemStockOptions, useOutletItemStockTableState } from "../use.outlet";
import { getOutletTransferColumns } from "./outlet-transfer-columns";

// The sentinel of "Semua". A slug, a direction, and a status group never hold "*" (L335).
const ALL = "*";
const SEARCH_LABEL = "Cari nomor dokumen";
const DIRECTIONS = Object.keys(OUTLET_DIRECTION_LABELS) as OutletTransferDirection[];
const columns = getOutletTransferColumns();

interface OutletTransferTabProps {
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

/** The two empty cases of the tab (ui.md S7f → States). */
function TransferEmptyState({ filtered }: { filtered: boolean }) {
    return (
        <div className="flex flex-col items-center gap-1 py-10 text-center">
            <p className="text-sm font-semibold text-foreground">
                {filtered ? "Tidak ada transfer yang cocok. Ubah pencarian atau filter." : "Belum ada transfer outlet."}
            </p>
        </div>
    );
}

/**
 * The tab Transfer: the item transfers with an outlet end, Kiriman and Retur (ui.md S7f, Tab Transfer; BR77, BR78). One toolbar
 * holds "Buat Retur", the one primary action. A row opens the outlet transfer page. The list is paged (ADR 0026).
 */
export function OutletTransferTab({ search, onSearchChange }: OutletTransferTabProps) {
    const query = toOutletTransferQuery(search);
    const list = useTransferList(query);
    const outlets = useOutletItemStockOptions({ take: 100 });
    const table = useOutletItemStockTableState(search, onSearchChange);

    const rows = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const hasFilters = Boolean(search.search || search.outlet || search.direction || search.status_group);
    const toolbar = () => (
        <ListReportToolbar
            entityLabel="Transfer Outlet"
            title="Transfer outlet"
            total={total}
            selectedCount={0}
            // The slot of the direct buttons holds the primary action: it sits next to "Muat Ulang" as in the wireframe.
            reports={(
                <Can perm={PERMISSIONS.outlet.itemStockTransfer}>
                    <Button asChild size="sm">
                        <Link to="/outlet/item-stock/transfer/new">Buat Retur</Link>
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
            <div role="group" aria-label="Cari dan Filter Transfer" className="flex flex-wrap items-center gap-2">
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
                <FilterSelect label="Outlet" value={search.outlet} onChange={(outlet) => onSearchChange({ outlet, page: 1 })}>
                    {(outlets.data ?? []).map((outlet) => <SelectItem key={outlet.slug} value={outlet.slug}>{outlet.name}</SelectItem>)}
                </FilterSelect>
                <FilterSelect label="Arah" value={search.direction} onChange={(direction) => onSearchChange({ direction: DIRECTIONS.find((item) => item === direction), page: 1 })}>
                    {DIRECTIONS.map((direction) => <SelectItem key={direction} value={direction}>{OUTLET_DIRECTION_LABELS[direction]}</SelectItem>)}
                </FilterSelect>
                <FilterSelect label="Status" value={search.status_group} onChange={(group) => onSearchChange({ status_group: STOCK_TRANSFER_STATUS_GROUPS.find((item) => item === group), page: 1 })}>
                    {STOCK_TRANSFER_STATUS_GROUPS.map((group: StockTransferStatusGroupEnumDTO) => <SelectItem key={group} value={group}>{transferStatusGroupLabels[group]}</SelectItem>)}
                </FilterSelect>
            </div>

            {list.isError && (
                <Alert variant="destructive" className="rounded-md">
                    <AlertTitle>Transfer outlet gagal dimuat. Coba lagi.</AlertTitle>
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
                    tableId="item-stock-outlet-transfer"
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
                    {!list.isError && <TransferEmptyState filtered={hasFilters} />}
                </>
            )}
        </div>
    );
}
