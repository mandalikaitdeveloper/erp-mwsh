import { useState, type ReactNode } from "react";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { ITEM_STOCK_SORT_KEYS, type ResponseItemStockItemDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { allowedConditionMoves } from "@/features/warehouse/stock/condition/condition-moves";
import { useItemStockList, useItemStockLocations, useItemStockTableState } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import { ImportEntryLink } from "./import-entry-link";
import { getStockDaftarColumns } from "./stock-columns";
import { StockEmptyState, StockLoadError } from "./stock-empty-state";
import { StockFilterDialog, StockFilterRow } from "./stock-filter-dialog";
import { StockDaftarReportButtons } from "./stock-report-buttons";
import { countStockFilters, itemStockWriteKeyOf, sortPatchOf, toDaftarQuery, type ItemStockSearch } from "../stock-state";

interface StockDaftarProps {
    type: ItemStockType;
    search: ItemStockSearch;
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
    /** Opens the Adjust panel of a row. Undefined hides the action. */
    onAdjust?: (row: ResponseItemStockItemDTO) => void;
    /** Opens the panel "Ubah Kondisi" of a row. Undefined hides the action. */
    onChangeCondition?: (row: ResponseItemStockItemDTO) => void;
}

/** The Daftar tab: the live balance of every Warehouse. Search, the Filter dialog, the toolbar, and the paged table (ui.md, Tab Daftar). No month (BR5). */
export function StockDaftar({ type, search, onSearchChange, onAdjust, onChangeCondition }: StockDaftarProps) {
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
    const canAdjust = has(itemStockWriteKeyOf(type));
    // The import entry needs the same write key. The button "Lainnya" shows at every width with it (AC85).
    const manageData = canAdjust && <ImportEntryLink type={type} />;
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
        onChangeCondition: type === "fg" && allowedConditionMoves(has).length > 0 ? onChangeCondition : undefined,
    });
    const title = type === "fg" ? "Item FG" : "Item RM";
    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar
            entityLabel={title}
            title={title}
            total={total}
            selectedCount={0}
            columnSettings={columnSettings}
            reports={<StockDaftarReportButtons type={type} search={search} visibleColumnIds={visibleColumnIds} />}
            manageData={manageData}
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
                <StockFilterDialog type={type} search={search} locations={locations.data?.locations ?? []} onApply={onSearchChange} />
            </StockFilterRow>

            {list.isError && (
                <StockLoadError title="Stok gagal dimuat. Coba lagi." error={list.error} disabled={list.isFetching} onRetry={() => void list.refetch()} />
            )}
            {list.isLoading ? (
                <TableSkeleton />
            ) : rows.length > 0 ? (
                <DataTable
                    tableId={`item-stock-${type}-daftar`}
                    renderToolbar={toolbar}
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
            ) : (
                // Without rows the table is not rendered: its own empty row would repeat the empty state (DS-G06).
                <>
                    {toolbar()}
                    {!list.isError && <StockEmptyState type={type} kind={hasFilters ? "filtered" : "none"} />}
                </>
            )}
        </div>
    );
}
