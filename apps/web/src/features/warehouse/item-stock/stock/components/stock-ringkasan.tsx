import { useState, type ReactNode } from "react";
import { MonthRangePicker } from "@/components/ui/form/month-range-picker";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import { ITEM_STOCK_SUMMARY_SORT_KEYS, type ResponseItemStockSummaryItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { useItemStockSummary } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import { getStockRingkasanColumns } from "./stock-columns";
import { StockEmptyState, StockLoadError } from "./stock-empty-state";
import { StockFilterRow } from "./stock-filter-dialog";
import { StockRingkasanReportButtons } from "./stock-report-buttons";
import { monthRangeOf, rangeLimitMessageOf, sortPatchOf, toRingkasanQuery, type ItemStockSearch } from "../stock-state";

interface StockRingkasanProps {
    type: ItemStockType;
    search: ItemStockSearch;
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
}

type MonthRange = { from: string; to: string };

/**
 * The Ringkasan tab: the stock movement report of a month range, one row per item (ui.md, Tab Ringkasan, BR7).
 * The range is one picker of fixed width; it defaults to the current month (BR21, L388).
 */
export function StockRingkasan({ type, search, onSearchChange }: StockRingkasanProps) {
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

    // A pick that makes the range longer than the maximum is refused at its field. The URL keeps the last valid range,
    // the picker shows the pick, so the next click can fix it (DS-M02). A reset returns to the default month.
    const [draft, setDraft] = useState<MonthRange>();
    const [rangeError, setRangeError] = useState<string>();
    const applied = monthRangeOf(search);
    const shown = draft ?? { from: applied.period_month, to: applied.period_month_to };
    const pickRange = (value: { from?: string; to?: string }) => {
        const { from, to } = value;
        if (!from || !to) {
            setDraft(undefined);
            setRangeError(undefined);
            onSearchChange({ period_month: undefined, period_month_to: undefined, page: 1 });
            return;
        }
        const message = rangeLimitMessageOf(from, to);
        setRangeError(message);
        setDraft(message ? { from, to } : undefined);
        if (!message) onSearchChange({ period_month: from, period_month_to: to, page: 1 });
    };

    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar
            entityLabel={title}
            title={title}
            total={total}
            selectedCount={0}
            columnSettings={columnSettings}
            reports={<StockRingkasanReportButtons type={type} search={search} visibleColumnIds={visibleColumnIds} />}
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
                <StockLoadError error={summary.error} disabled={summary.isFetching} onRetry={() => void summary.refetch()} />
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
