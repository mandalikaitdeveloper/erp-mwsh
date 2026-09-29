import type { ColumnDef } from "@tanstack/react-table";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FormulaHint } from "@/features/forecast/rm/components/column-cells";
import {
    formatForecastPeriod,
    formatQty,
} from "@/features/forecast/components/period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { SafetyPercentagePopover } from "./safety-percentage-popover";
import { ForecastProductLabel } from "@/features/forecast/components/forecast-product-label";

type Period = { month: number; year: number };

export function getForecastOthersColumns({
    periods,
    safetyWindowMonths,
    salesHistoryMonths,
    onEditBase,
    onResetRow,
    sortBy,
    sortOrder,
    onSort,
}: {
    periods: Period[];
    safetyWindowMonths: number;
    salesHistoryMonths: number;
    onEditBase: (row: ResponseForecastDTO, period: Period) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
}): ColumnDef<ResponseForecastDTO>[] {
    return [
        {
            id: "fg_code",
            enableHiding: false,
            header: () => <SortableHeader label="Kode" sortKey="code" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort ?? (() => {})} />,
            cell: ({ row }) => (
                <span className="font-mono text-[10px] font-bold">{row.original.fg_code ?? "-"}</span>
            ),
        },
        {
            id: "fg_name",
            enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama FG</span>,
            cell: ({ row }) => <ForecastProductLabel row={row.original} />,
        },
        {
            id: "sales-history",
            header: () => (
                <span className="text-[9px] uppercase">
                    Riwayat Penjualan ({salesHistoryMonths} bln)
                </span>
            ),
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {row.original.sales_history.map((h) => (
                        <div key={`${h.year}-${h.month}`} className="flex min-w-[64px] flex-col items-center gap-1">
                            <span className="text-[9px] font-medium text-muted-foreground">
                                {formatForecastPeriod(h.month, h.year)}
                            </span>
                            <div className="flex h-9 w-full items-center justify-center rounded-md border border-info/25 bg-info/10">
                                <span className="text-[10px] font-bold tabular-nums text-info">
                                    {formatQty(h.actual_sales)}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            ),
        },
        {
            id: "forecast-values",
            header: () => <span className="text-[9px] uppercase">Forecast</span>,
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {periods.map((period) => {
                        const found = row.original.monthly_data.find(
                            (m) => m.month === period.month && m.year === period.year,
                        );
                        const locked = found?.status === "FINALIZED";
                        return (
                            <div key={`${period.year}-${period.month}`} className="flex min-w-[64px] flex-col items-center gap-1">
                                <span className="text-[9px] font-medium text-muted-foreground">
                                    {formatForecastPeriod(period.month, period.year)}
                                </span>
                                <Can
                                    perm={PERMISSIONS.forecast.adjust}
                                    fallback={
                                        <div className="flex h-9 w-full items-center justify-center rounded-md border border-border bg-muted/20">
                                            <span className="text-[10px] font-bold tabular-nums">
                                                {formatQty(found?.base_forecast ?? 0)}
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
                                        className="flex h-9 w-full items-center justify-center rounded-md border border-border bg-card hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <span className="text-[10px] font-bold tabular-nums">
                                            {formatQty(found?.base_forecast ?? 0)}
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
            id: "safety_percentage",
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
                <SafetyPercentagePopover row={row.original} safetyWindowMonths={safetyWindowMonths} />
            ),
        },
        {
            id: "effective_safety_stock",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Safety Stok
                    <FormulaHint
                        title="Safety Stock — FG Others"
                        formula={`SS = (Rata-rata pengeluaran FG ${safetyWindowMonths} bulan) × %Safety`}
                        description="Safety reserve dihitung dari pengeluaran langsung Finished Good, bukan resep (BOM)."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.safety_stock)}
                </span>
            ),
        },
        {
            id: "total_forecast",
            header: () => <span className="text-[9px] uppercase">Total Fc</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.total_forecast)}
                </span>
            ),
        },
        {
            id: "current_stock",
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.current_stock)}
                </span>
            ),
        },
        {
            id: "need_produce",
            header: () => <span className="text-[9px] uppercase">Need Produce</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-warning">
                    {row.original.need_produce > 0 ? formatQty(row.original.need_produce) : "-"}
                </span>
            ),
        },
        {
            id: "actions",
            header: "AKSI",
            cell: ({ row }) => (
                <Can perm={PERMISSIONS.forecast.adjust}>
                    <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Reset forecast ${row.original.fg_name}`}
                        className="h-8 text-destructive hover:bg-destructive/10"
                        onClick={() => onResetRow(row.original)}
                    >
                        <RotateCcw className="size-3.5" />
                    </Button>
                </Can>
            ),
        },
    ];
}
