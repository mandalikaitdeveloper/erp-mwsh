import { useState, type ReactNode } from "react";
import { MonthRangePicker } from "@/components/ui/form/month-range-picker";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { ITEM_STOCK_SUMMARY_SORT_KEYS, type ResponseItemStockSummaryItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { ImportEntryLink } from "../../import/components/import-entry-link";
import { useItemStockSummary } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import { getStockRingkasanColumns } from "./stock-columns";
import { StockEmptyState, StockLoadError } from "./stock-empty-state";
import { StockFilterRow } from "./stock-filter-dialog";
import { StockRingkasanReportButtons } from "./stock-report-buttons";
import { itemStockWriteKeyOf, sortPatchOf, toRingkasanQuery, type ItemStockSearch } from "../stock-state";
import { useMonthRangeDraft } from "../use.month-range";

interface StockRingkasanProps {
    type: ItemStockType;
    search: ItemStockSearch;
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
}

/**
 * The Ringkasan tab: the stock movement report of a month range, one row per item (ui.md, Tab Ringkasan, BR7).
 * The range is one picker of fixed width; it defaults to the current month (BR21, L388).
 */
export function StockRingkasan({ type, search, onSearchChange }: StockRingkasanProps) {
    const { has } = usePermissions();
    const query = toRingkasanQuery(search);
    const summary = useItemStockSummary(type, query);
    // The visible column ids in table order: the report body follows them (BR36). Undefined until the table reports them.
    const [visibleColumnIds, setVisibleColumnIds] = useState<string[] | undefined>();
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", (value) => {
        onSearchChange({ search: value.trim() || undefined, page: 1 });
    });

    const rows = summary.data?.items ?? [];
    const total = summary.data?.total ?? 0;
    const sort = { sortBy: search.sortBy, sortOrder: search.sortOrder };
    const columns = getStockRingkasanColumns({
        type,
        sort,
        onSort: (key) => {
            const patch = sortPatchOf(ITEM_STOCK_SUMMARY_SORT_KEYS, sort, key);
            if (patch) onSearchChange(patch);
        },
    });
    const title = type === "fg" ? "Item FG" : "Item RM";

    const { range: shown, error: rangeError, pick: pickRange } = useMonthRangeDraft(search, (patch) => onSearchChange({ ...patch, page: 1 }));

    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar
            entityLabel={title}
            title={title}
            total={total}
            selectedCount={0}
            columnSettings={columnSettings}
            reports={<StockRingkasanReportButtons type={type} search={search} visibleColumnIds={visibleColumnIds} />}
            // The import entry needs the write key of the type. The button "Lainnya" shows at every width with it (AC85).
            manageData={has(itemStockWriteKeyOf(type)) && <ImportEntryLink type={type} />}
            showTableTools
            reloadLabel="Muat Ulang Daftar"
            onClearSelection={() => undefined}
            isFetching={summary.isFetching}
            onRefresh={() => void summary.refetch()}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <StockFilterRow search={searchInput} onSearchChange={setSearchInput}>
                {/* The picker offers no year after the current one: a later month holds no movement. */}
                <MonthRangePicker from={shown.from} to={shown.to} maxYear={Number(currentPeriodMonth().slice(0, 4))} onChange={pickRange} />
                {rangeError && <p role="alert" className="w-full text-xs text-destructive">{rangeError}</p>}
            </StockFilterRow>

            {summary.isError && (
                <StockLoadError title="Stok gagal dimuat. Coba lagi." error={summary.error} disabled={summary.isFetching} onRetry={() => void summary.refetch()} />
            )}
            {summary.isLoading ? (
                <TableSkeleton />
            ) : rows.length > 0 ? (
                <DataTable
                    tableId={`item-stock-${type}-ringkasan`}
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
                    getRowId={(row: ResponseItemStockSummaryItemDTO) => row.item_id}
                />
            ) : (
                // Without rows the table is not rendered: its own empty row would repeat the empty state (DS-G06).
                <>
                    {toolbar()}
                    {!summary.isError && <StockEmptyState type={type} kind={search.search ? "filtered" : "none"} />}
                </>
            )}
        </div>
    );
}
