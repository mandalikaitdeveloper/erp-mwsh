import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FormulaHint } from "@/features/forecast/rm/components/column-cells";
import {
    formatQty,
    formatForecastQty,
} from "@/features/forecast/components/period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { ForecastProductLabel } from "@/features/forecast/components/forecast-product-label";
import { SalesHistoryHeader, SalesHistoryValues } from "@/features/forecast/components/forecast-sales-history";
import { ForecastPeriodsHeader } from "@/features/forecast/components/forecast-periods-header";
import { ForecastNeedProduceCell } from "@/features/forecast/components/forecast-need-produce-cell";

import { OthersMonthCell } from "./others-month-cell";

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
                    {periods.map((period) => (
                        <OthersMonthCell key={`${period.year}-${period.month}`} row={row.original} period={period} readOnly={readOnly} onEdit={onEditBase} />
                    ))}
                </div>
            ),
        },
        {
            id: "total_forecast",
            meta: { label: "Total Fc" },
            header: () => <span className="flex items-center gap-1 text-[9px] uppercase">Total Fc <FormulaHint title="Total Fc" formula="Total Fc = jumlah Net semua bulan" description="Net = input forecast dikurangi alokasi Stok FG. Stok dipakai mulai bulan pertama." /></span>,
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
