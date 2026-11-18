import type { ColumnDef } from "@tanstack/react-table";
import type {
    ResponseSalesAnalyticsDTO,
    ResponseSalesAnalyticsPeriodDTO,
    ResponseSalesAnalyticsSummaryItemDTO,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { SortableHeader } from "@/components/ui/table/sortable";
import { formatNumber } from "@/lib/utils";
import { SALES_ANALYTICS_TOTAL_LABELS, type SalesAnalyticsTab } from "../sales-analytics.labels";
import { formatMonthShort, formatProductSize } from "../sales-analytics-format";
import { MomIndicator } from "./mom-indicator";

interface Props {
    tab: SalesAnalyticsTab;
    periods: ResponseSalesAnalyticsPeriodDTO[];
    /** The BR8 totals of the summary query. The footer shows them as they are. */
    summary: ResponseSalesAnalyticsSummaryItemDTO[] | undefined;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
}

const periodKey = ({ year, month }: ResponseSalesAnalyticsPeriodDTO): string => `${year}-${month}`;
export const periodColumnId = (period: ResponseSalesAnalyticsPeriodDTO): string => `period_${period.year}_${period.month}`;

export const salesAnalyticsColumns = ({ tab, periods, summary, sortBy, sortOrder, onSort }: Props): ColumnDef<ResponseSalesAnalyticsDTO>[] => {
    const summaryByPeriod = new Map((summary ?? []).map((item) => [periodKey(item), item]));
    const grandTotal = summary?.reduce((sum, item) => sum + item.quantity, 0);

    const periodColumns: ColumnDef<ResponseSalesAnalyticsDTO>[] = periods.map((period) => {
        const label = formatMonthShort(period);
        return {
            id: periodColumnId(period),
            meta: { label },
            enableSorting: false,
            header: () => <div className="w-full text-right text-[9px] font-bold uppercase">{label}</div>,
            cell: ({ row }) => {
                const month = row.original.months.find((item) => periodKey(item) === periodKey(period));
                if (!month) return <div className="text-right text-muted-foreground">—</div>;
                return (
                    <div className="flex flex-col items-end gap-0.5">
                        <span className="text-sm font-semibold tabular-nums text-foreground">{formatNumber(month.quantity)}</span>
                        <MomIndicator trend={month.trend} percentage={month.percentage} />
                    </div>
                );
            },
            footer: () => {
                const item = summaryByPeriod.get(periodKey(period));
                if (!item) return <div className="text-right text-muted-foreground">—</div>;
                return (
                    <div className="flex flex-col items-end gap-0.5">
                        <span className="text-sm font-bold tabular-nums">{formatNumber(item.quantity)}</span>
                        <MomIndicator trend={item.trend} percentage={item.percentage} />
                    </div>
                );
            },
        };
    });

    return [
        {
            id: "product",
            meta: { label: "Produk" },
            // The identifier column stays visible (DS-G02). The header buttons sort, not the header cell.
            enableHiding: false,
            enableSorting: false,
            header: () => (
                <div className="flex items-center gap-1">
                    <SortableHeader label="Kode" sortKey="fg_code" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
                    <SortableHeader label="Nama" sortKey="fg_name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
                </div>
            ),
            cell: ({ row }) => {
                const { fg_code, fg_name, category_name, fg_size, unit_name } = row.original;
                return (
                    <div className="flex min-w-48 flex-col">
                        <span className="text-sm font-bold text-foreground">{fg_code}</span>
                        <span className="text-sm text-foreground">{fg_name}</span>
                        <span className="text-[9px] text-muted-foreground">
                            {category_name ? `${category_name} · ` : ""}
                            {formatProductSize(fg_size, unit_name)}
                        </span>
                    </div>
                );
            },
            footer: () => <span className="text-[10px] font-bold uppercase">{SALES_ANALYTICS_TOTAL_LABELS[tab].footerLabel}</span>,
        },
        ...periodColumns,
        {
            id: "total_quantity",
            meta: { label: "Total Qty" },
            enableSorting: false,
            header: () => (
                <div className="flex w-full justify-end">
                    <SortableHeader label="Total Qty" sortKey="total_quantity" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
                </div>
            ),
            cell: ({ row }) => <div className="text-right text-sm font-bold tabular-nums text-foreground">{formatNumber(row.original.total_quantity)}</div>,
            footer: () => <div className="text-right text-sm font-bold tabular-nums">{grandTotal === undefined ? "—" : formatNumber(grandTotal)}</div>,
        },
    ];
};
