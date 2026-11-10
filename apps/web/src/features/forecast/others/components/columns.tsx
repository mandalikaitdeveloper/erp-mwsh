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
import { SafetyPercentagePopover } from "./safety-percentage-popover";
import { ForecastProductLabel } from "@/features/forecast/components/forecast-product-label";
import { SalesHistoryHeader, SalesHistoryValues } from "@/features/forecast/components/forecast-sales-history";
import { ForecastPeriodsHeader } from "@/features/forecast/components/forecast-periods-header";
import { ForecastNeedProduceCell } from "@/features/forecast/components/forecast-need-produce-cell";

import type { SalesHistoryView } from "@/features/forecast/sales-history-view";

type Period = { month: number; year: number };

export function getForecastOthersColumns({
    periods,
    safetyWindowMonths,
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
    safetyWindowMonths: number | null;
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
            header: () => <ForecastPeriodsHeader periods={periods} loading={false} showGrowth={false} />,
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
                                {(found?.safety_addition ?? 0) > 0 && (
                                    <span
                                        aria-label={`Forecast ${formatForecastPeriod(period.month, period.year)} sudah termasuk Safety Stock Toko ${formatForecastQty(row.original.safety_stock_outlet)} dan Gudang ${formatForecastQty(row.original.safety_stock_warehouse)}`}
                                        className="flex flex-col items-center whitespace-nowrap text-[8px] font-semibold leading-[10px] tabular-nums text-info"
                                    >
                                        <span>+Toko {formatForecastQty(row.original.safety_stock_outlet)}</span>
                                        <span>+Gudang {formatForecastQty(row.original.safety_stock_warehouse)}</span>
                                    </span>
                                )}
                            </div>
                        );
                    })}
                </div>
            ),
        },
        {
            id: "safety_percentage",
            meta: { label: "%Safety" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    %Safety
                    <FormulaHint
                                title="% Safety Stock — FG Others"
                                formula={`SS = (Rata-rata pengeluaran FG ${safetyWindowMonths} bulan) × %Safety`}
                                description={`Persentase per-FG. N = ${safetyWindowMonths} bulan, diatur di Pengaturan Forecast. Kosong (0%) berarti safety stock 0.`}
                    />
                </span>
            ),
            cell: ({ row }) => (
                readOnly ? <span className="text-sm font-bold tabular-nums">{formatQty(row.original.safety_percentage)}%</span> : <SafetyPercentagePopover row={row.original} safetyWindowMonths={safetyWindowMonths ?? 0} />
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
            id: "safety_stock",
            meta: { label: "Safety Stock FC" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Safety Stock FC
                    <FormulaHint
                        title="Safety Stock FC (Others)"
                        formula={`Safety Stock FC = rata-rata pengeluaran FG ${safetyWindowMonths} bulan sebelum periode × %Safety ÷ 100`}
                        description={`${safetyWindowMonths} = Window Safety Stock (Pengaturan Forecast). Nilai disimpan saat Forecast Others diisi atau %Safety diubah. Safety Stock Toko dan Gudang tidak ada di kolom ini: keduanya sudah di dalam Forecast M1.`}
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-success">
                    {formatForecastQty(row.original.safety_stock)}
                </span>
            ),
        },
        {
            id: "total_demand",
            meta: { label: "Total Demand" },
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Demand
                    <FormulaHint title="Total Demand" formula="Total Demand = Total Fc + Safety Stock FC" description="Safety Stock Toko dan Gudang sudah di dalam Total Fc lewat Forecast M1, jadi dihitung satu kali." />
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
