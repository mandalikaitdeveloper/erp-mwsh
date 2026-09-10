import type { ColumnDef } from "@tanstack/react-table";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FormulaHint } from "@/features/forecast/rm/components/column-cells";
import {
    formatForecastPeriod,
    formatQty,
} from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { SafetyPercentagePopover } from "./safety-percentage-popover";

type Period = { month: number; year: number };

export function getForecastOthersColumns({
    periods,
    safetyWindowMonths,
    salesHistoryMonths,
    onEditBase,
    onResetRow,
}: {
    periods: Period[];
    safetyWindowMonths: number;
    salesHistoryMonths: number;
    onEditBase: (row: ResponseForecastRmDTO, period: Period) => void;
    onResetRow: (row: ResponseForecastRmDTO) => void;
}): ColumnDef<ResponseForecastRmDTO>[] {
    return [
        {
            id: "rm_code",
            enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Kode</span>,
            cell: ({ row }) => (
                <span className="font-mono text-[10px] font-bold">{row.original.rm_code ?? "-"}</span>
            ),
        },
        {
            id: "rm_name",
            enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama RM</span>,
            cell: ({ row }) => (
                <span className="font-medium text-foreground">{row.original.rm_name}</span>
            ),
        },
        {
            id: "sales-history",
            header: () => (
                <span className="text-[9px] uppercase">
                    Riwayat Pemakaian ({salesHistoryMonths} bln)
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
                                    perm={PERMISSIONS.forecastRm.adjust}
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
                                        aria-label={`Ubah base forecast ${row.original.rm_name} ${formatForecastPeriod(period.month, period.year)}`}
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
                        title="% Safety Stock — Others"
                        formula={`SS = (Total Pemakaian ${safetyWindowMonths} bulan ÷ ${safetyWindowMonths}) × %Safety`}
                        description={`Persentase per-RM. N = ${safetyWindowMonths} bulan, diatur di Pengaturan Forecast. Kosong (0%) berarti safety stock 0 — tidak ada default tersembunyi.`}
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
                        title="Safety Stock — Others"
                        formula={`SS = (Σ pemakaian aktual ${safetyWindowMonths} bulan ÷ ${safetyWindowMonths}) × %Safety`}
                        description="Pemakaian aktual dibaca langsung dari pengeluaran RM, bukan dari resep (BOM) — RM Others tidak punya resep."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.effective_safety_stock)}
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
            id: "open_po_quantity",
            header: () => <span className="text-[9px] uppercase">Open PO</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {formatQty(row.original.open_po_quantity)}
                </span>
            ),
        },
        {
            id: "recommendation_quantity",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Rekomendasi
                    <FormulaHint
                        title="Rekomendasi Pembelian"
                        formula="Rekomendasi = max(0, Total Need − (Stok − Safety Stock + Open PO))"
                        description="Kebutuhan beli setelah memperhitungkan stok tersedia dan PO yang masih terbuka."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-warning">
                    {row.original.recommendation_quantity > 0
                        ? formatQty(row.original.recommendation_quantity)
                        : "-"}
                </span>
            ),
        },
        {
            id: "need_produce",
            header: () => <span className="text-[9px] uppercase">Need Purch.</span>,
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
                <Can perm={PERMISSIONS.forecastRm.adjust}>
                    <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Reset forecast ${row.original.rm_name}`}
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
