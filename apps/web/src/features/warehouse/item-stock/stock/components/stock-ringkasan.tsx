import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { DataTable } from "@/components/ui/table/data";
import { ListReportToolbar } from "@/components/ui/table/list-report-toolbar";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { ITEM_STOCK_SUMMARY_SORT_KEYS, type ResponseItemStockSummaryItemDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { useItemStockSummary } from "../use.stock";
import type { ItemStockType } from "../stock.service";
import { getStockRingkasanColumns } from "./stock-columns";
import { StockEmptyState, StockLoadError } from "./stock-empty-state";
import { StockRingkasanReportButtons } from "./stock-report-buttons";
import { currentPeriodMonth, periodMonthRange } from "@erp/shared/lib/period-month";
import { rangeLimitMessageOf, sortPatchOf, toRingkasanQuery, type ItemStockSearch } from "../stock-state";
import { heldPeriodsOf } from "../stock-report";

interface StockRingkasanProps {
    type: ItemStockType;
    search: ItemStockSearch;
    onSearchChange: (patch: Partial<ItemStockSearch>) => void;
}

type RangeField = "from" | "to";
type RangePatch = Partial<Pick<ItemStockSearch, "period_month" | "period_month_to">>;

function monthValueOf(period: string) {
    const [year, month] = period.split("-").map(Number);
    return { month, year };
}

function periodOf(value: { month: number; year: number }): string {
    return `${value.year}-${String(value.month).padStart(2, "0")}`;
}

/** The Ringkasan tab: one row per item, one column per month of the range (ui.md, Tab Ringkasan). */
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
    const heldPeriods = heldPeriodsOf(rows);
    const months = periodMonthRange(query.period_month ?? currentPeriodMonth(), query.period_month_to ?? currentPeriodMonth());
    const sort = { sortBy: search.sortBy, sortOrder: search.sortOrder };
    const columns = getStockRingkasanColumns({
        type,
        months,
        sort,
        onSort: (key) => {
            const patch = sortPatchOf(ITEM_STOCK_SUMMARY_SORT_KEYS, sort, key);
            if (patch) onSearchChange(patch);
        },
    });
    const title = type === "fg" ? "Item FG" : "Item RM";
    const thisMonth = monthValueOf(currentPeriodMonth());
    // A pick that makes the range longer than the maximum is refused at its field. The URL keeps the last valid range (DS-M02).
    const [rangeError, setRangeError] = useState<{ field: RangeField; message: string }>();
    const pickRange = (field: RangeField, patch: RangePatch) => {
        const from = patch.period_month ?? query.period_month ?? currentPeriodMonth();
        const to = patch.period_month_to ?? search.period_month_to ?? from;
        const message = rangeLimitMessageOf(from, to);
        setRangeError(message ? { field, message } : undefined);
        if (!message) onSearchChange({ ...patch, page: 1 });
    };
    const toolbar = (columnSettings?: ReactNode) => (
        <ListReportToolbar
            entityLabel={title}
            title={title}
            total={total}
            selectedCount={0}
            columnSettings={columnSettings}
            reports={<StockRingkasanReportButtons type={type} search={search} visibleColumnIds={visibleColumnIds} heldPeriods={heldPeriods} />}
            showTableTools
            reloadLabel="Muat Ulang Daftar"
            onClearSelection={() => undefined}
            isFetching={summary.isFetching}
            onRefresh={() => void summary.refetch()}
        />
    );

    return (
        <div className="flex w-full min-w-0 flex-col gap-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-end">
                <div className="relative md:max-w-xs md:flex-1">
                    <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        aria-label="Cari SKU atau nama"
                        placeholder="Cari SKU atau nama"
                        className="h-9 pl-8"
                        value={searchInput}
                        onChange={(event) => setSearchInput(event.target.value)}
                    />
                </div>
                <div className="flex flex-wrap items-end gap-3">
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-muted-foreground">Dari</span>
                        <MonthPicker
                            value={monthValueOf(query.period_month ?? currentPeriodMonth())}
                            max={thisMonth}
                            onChange={(value) => pickRange("from", { period_month: periodOf(value) })}
                        />
                        {rangeError?.field === "from" && <p role="alert" className="text-xs text-destructive">{rangeError.message}</p>}
                    </div>
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-muted-foreground">Sampai</span>
                        <MonthPicker
                            value={monthValueOf(query.period_month_to ?? currentPeriodMonth())}
                            max={thisMonth}
                            onChange={(value) => pickRange("to", { period_month_to: periodOf(value) })}
                        />
                        {rangeError?.field === "to" && <p role="alert" className="text-xs text-destructive">{rangeError.message}</p>}
                    </div>
                </div>
            </div>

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
