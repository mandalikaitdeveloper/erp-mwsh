import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { ITEM_STOCK_SORT_KEYS, type ResponseItemStockItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { useItemStockList, useItemStockLocations, useItemStockTableState } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import { getStockDaftarColumns } from "./stock-columns";
import { StockEmptyState, StockLoadError } from "./stock-empty-state";
import { StockFilterDialog } from "./stock-filter-dialog";
import { StockDaftarReportButtons } from "./stock-report-buttons";
import { countStockFilters, currentPeriodMonth, sortPatchOf, toDaftarQuery, type ItemStockSearch } from "./stock-state";

interface StockDaftarProps {
    type: ItemStockType;
    search: ItemStockSearch;
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
    /** Opens the Adjust panel of a row. Undefined hides the action. */
    onAdjust?: (row: ResponseItemStockItemDTO) => void;
}

const ADJUST_KEY = { fg: PERMISSIONS.warehouse.itemStockFgWrite, rm: PERMISSIONS.warehouse.itemStockRmWrite } as const;

function monthValueOf(period: string) {
    const [year, month] = period.split("-").map(Number);
    return { month, year };
}

function periodOf(value: { month: number; year: number }): string {
    return `${value.year}-${String(value.month).padStart(2, "0")}`;
}

/** The Daftar tab: search, month, the Filter dialog, the toolbar, and the paged table (ui.md, Tab Daftar). */
export function StockDaftar({ type, search, onSearchChange, onAdjust }: StockDaftarProps) {
    const { has } = usePermissions();
    const query = toDaftarQuery(search);
    const list = useItemStockList(type, query);
    const locations = useItemStockLocations(type);
    const table = useItemStockTableState(query, (next) => onSearchChange(next));
    // The visible column ids in table order: the report body follows them (BR36). Undefined until the table reports them.
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();

    const rows = list.data?.items ?? [];
    const total = list.data?.total ?? 0;
    const hasFilters = Boolean(search.search) || countStockFilters(search) > 0;
    const canAdjust = has(ADJUST_KEY[type]);
    const adjust = canAdjust && onAdjust ? onAdjust : undefined;
    const sort = { sortBy: search.sortBy, sortOrder: search.sortOrder };
    const columns = getStockDaftarColumns({
        type,
        locations: list.data?.locations ?? [],
        sort,
        onSort: (key) => {
            const patch = sortPatchOf(ITEM_STOCK_SORT_KEYS, sort, key);
            if (patch) onSearchChange(patch);
        },
        onAdjust: adjust,
    });
    const title = type === "fg" ? "Item FG" : "Item RM";

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <div className="relative md:max-w-xs md:flex-1">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        aria-label="Cari SKU atau nama"
                        placeholder="Cari SKU atau nama"
                        className="h-9 pl-8"
                        value={table.search}
                        onChange={(event) => table.setSearch(event.target.value)}
                    />
                </div>
                <MonthPicker
                    value={monthValueOf(search.period_month ?? currentPeriodMonth())}
                    max={monthValueOf(currentPeriodMonth())}
                    onChange={(value) => onSearchChange({ period_month: periodOf(value), page: 1 })}
                />
                <StockFilterDialog type={type} search={search} locations={locations.data?.locations ?? []} onApply={onSearchChange} />
            </div>

            {list.isError && (
                <StockLoadError error={list.error} disabled={list.isFetching} onRetry={() => void list.refetch()} />
            )}
            {list.isLoading ? (
                <TableSkeleton />
            ) : (
                <DataTable
                    tableId={`item-stock-${type}-daftar`}
                    renderToolbar={(columnSettings) => (
                        <ListReportToolbar
                            entityLabel={title}
                            title={title}
                            total={total}
                            selectedCount={0}
                            columnSettings={columnSettings}
                            reports={<StockDaftarReportButtons type={type} search={search} visibleColumnIds={visibleColumnIds} />}
                            showTableTools
                            reloadLabel="Muat Ulang Daftar"
                            onClearSelection={() => undefined}
                            isFetching={list.isFetching}
                            onRefresh={() => void list.refetch()}
                        />
                    )}
                    columns={columns}
                    data={rows}
                    page={search.page}
                    pageSize={search.take}
                    total={total}
                    onPageChange={(page) => onSearchChange({ page })}
                    onPageSizeChange={(take) => onSearchChange({ take, page: 1 })}
                    virtualize={false}
                    onVisibleColumnIdsChange={setVisibleColumnIds}
                    getRowId={(row: ResponseItemStockItemDTO) => row.item_id}
                />
            )}
            {!list.isLoading && !list.isError && rows.length === 0 && (
                <StockEmptyState type={type} kind={hasFilters ? "filtered" : "none"} />
            )}
        </div>
    );
}
