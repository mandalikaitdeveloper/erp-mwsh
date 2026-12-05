import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FormulaHint } from "@/features/forecast/rm/components/column-cells";
import {
    formatForecastPeriod,
    formatQty,
    formatForecastQty,
} from "@/features/forecast/components/period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { ForecastProductLabel } from "@/features/forecast/components/forecast-product-label";
import { SalesHistoryHeader, SalesHistoryValues } from "@/features/forecast/components/forecast-sales-history";
import { ForecastPeriodsHeader } from "@/features/forecast/components/forecast-periods-header";
import { ForecastNeedProduceCell } from "@/features/forecast/components/forecast-need-produce-cell";

import type { SalesHistoryView } from "@/features/forecast/sales-history-view";

type Period = { month: number; year: number };

export function getForecastOthersColumns({
    periods,
    salesHistoryView,
    salesHistoryLabel,
    onSalesHistoryViewChange,
    onEditBase,
    onResetRow,
    sortBy,
    sortOrder,
    onSort,
    readOnly = false,
}: {
    readOnly?: boolean;
    periods: Period[];
    /** Display filter: how many Sales History months show. Never the calculation window. */
    salesHistoryView: number;
    salesHistoryLabel?: string;
    onSalesHistoryViewChange?: (view: SalesHistoryView) => void;
    onEditBase: (row: ResponseForecastDTO, period: Period) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
}): ColumnDef<ResponseForecastDTO>[] {
    const columns: ColumnDef<ResponseForecastDTO>[] = [
        {
            id: "fg_code",
            enableHiding: false,
            meta: { label: "Kode" },
            header: () => <SortableHeader label="Kode" sortKey="code" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort ?? (() => {})} />,
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold text-foreground">{row.original.fg_code ?? "-"}</span>
            ),
        },
        {
            id: "fg_name",
            enableHiding: false,
            meta: { label: "Nama FG" },
            header: () => <span className="text-[9px] uppercase">Nama FG</span>,
            cell: ({ row }) => <ForecastProductLabel row={row.original} showGroup={false} />,
        },
        {
            id: "sales-history",
            meta: { label: "Sales History · MoM" },
            header: () => <SalesHistoryHeader start={periods[0]} months={salesHistoryView} calculationLabel={salesHistoryLabel} onMonthsChange={onSalesHistoryViewChange} />,
            cell: ({ row }) => <SalesHistoryValues history={row.original.sales_history} months={salesHistoryView} />,
        },
        {
            id: "forecast-values",
            meta: { label: "Forecast" },
            header: () => <ForecastPeriodsHeader periods={periods} loading={false} showGrowth={false} showSafetyLegend={false} />,
            cell: ({ row }) => (
                <div className="flex items-start gap-2">
                    {periods.map((period) => {
                        const found = row.original.monthly_data.find(
                            (m) => m.month === period.month && m.year === period.year,
                        );
                        const locked = readOnly || found?.status === "FINALIZED";
                        if (readOnly) return <span key={`${period.year}-${period.month}`} className="flex h-7 min-w-[64px] items-center justify-center text-[10px] font-bold tabular-nums">{found ? formatForecastQty(found.final_forecast ?? found.base_forecast) : "—"}</span>;
                        return (
                            <div key={`${period.year}-${period.month}`} className="flex min-w-[64px] flex-1 flex-col items-center">
                                <Can
                                    perm={PERMISSIONS.forecast.adjust}
                                    fallback={
                                        <div className="flex h-7 w-full items-center justify-center rounded-md border border-transparent bg-card">
                                            <span className="text-[10px] font-bold tabular-nums text-foreground">
                                                {formatForecastQty(found?.final_forecast ?? found?.base_forecast ?? 0)}
                                            </span>
                                        </div>
                                    }
                                >
                                    <button
                                        type="button"
                                        disabled={locked}
                                        title={locked ? "Periode sudah difinalisasi" : "Ubah base forecast"}
                                        aria-label={`Ubah base forecast ${row.original.fg_name} ${formatForecastPeriod(period.month, period.year)}`}
                                        onClick={() => onEditBase(row.original, period)}
                                        className="flex h-7 w-full items-center justify-center rounded-md border border-transparent bg-card hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-card"
                                    >
                                        <span className="text-[10px] font-bold tabular-nums text-foreground">
                                            {formatForecastQty(found?.final_forecast ?? found?.base_forecast ?? 0)}
                                        </span>
                                    </button>
                                </Can>
                            </div>
                        );
                    })}
                </div>
            ),
        },
        {
            id: "total_forecast",
            meta: { label: "Total Fc" },
            header: () => <span className="text-[9px] uppercase">Total Fc</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatForecastQty(row.original.total_forecast)}
                </span>
            ),
        },
        {
            id: "total_demand",
            meta: { label: "Total Demand" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Demand
                    <FormulaHint title="Total Demand" formula="Total Demand = Total Fc" description="Forecast Others diisi manual. Tidak ada Safety Stock, Toko, atau Gudang." />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-destructive">{formatForecastQty(row.original.total_demand)}</span>,
        },
        {
            id: "current_stock",
            meta: { label: "Stok" },
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.current_stock)}
                </span>
            ),
        },
        {
            id: "need_produce",
            meta: { label: "Need Prod." },
            header: () => <span className="flex items-center gap-1 text-[9px] uppercase"><SortableHeader label="Need Prod." sortKey="need_produce" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort ?? (() => {})} /></span>,
            cell: ({ row }) => <ForecastNeedProduceCell row={row.original} />,
        },
        {
            id: "actions",
            header: "AKSI",
            cell: ({ row }) => (
                <Can perm={PERMISSIONS.forecast.adjust}>
                    <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Reset forecast ${row.original.fg_name}`}
                        className="h-7 border-destructive/25 px-2 py-0 text-[10px] font-bold text-destructive hover:bg-destructive/10"
                        onClick={() => onResetRow(row.original)}
                    >
                        Reset
                    </Button>
                </Can>
            ),
        },
    ];
    return columns.filter((column) => !readOnly || column.id !== "actions");
}
