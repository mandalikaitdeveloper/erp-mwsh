// apps/web/src/features/forecast/components/columns.tsx
import type { ColumnDef } from "@tanstack/react-table";
import { TrendingUpDown, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastMonthCell } from "./forecast-month-cell";
import { formatForecastPeriod, formatQty } from "./period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Period = { month: number; year: number };

// Header "?" icon — hover/tap reveals the formula behind a computed column.
// Formulas below are copied verbatim from forecast.service.ts (safety-stock
// block) — keep in sync if the engine formula changes.
function FormulaHint({ title, formula, description }: { title: string; formula: string; description?: string }) {
    return (
        <Tooltip delayDuration={150}>
            <TooltipTrigger asChild>
                <span className="inline-flex cursor-help items-center normal-case">
                    <CircleHelp className="size-3 text-muted-foreground transition-colors hover:text-primary" />
                </span>
            </TooltipTrigger>
            <TooltipContent variant="light" side="top" className="w-72 space-y-2 p-3">
                <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">
                    {title}
                </p>
                <div className="wrap-break-word rounded-md border border-border bg-muted p-2 font-mono text-[10px] leading-relaxed text-foreground">
                    {formula}
                </div>
                {description && (
                    <p className="text-[10px] italic leading-normal text-muted-foreground">{description}</p>
                )}
            </TooltipContent>
        </Tooltip>
    );
}

function SkuCell({ row, onRun }: { row: ResponseForecastDTO; onRun: (row: ResponseForecastDTO) => void }) {
    return (
        <div className="flex items-center gap-2">
            <Can perm={PERMISSIONS.forecast.run}>
                <Button
                    variant="outline" size="icon" className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20"
                    title="Run Forecast FG ini" onClick={() => onRun(row)}
                >
                    <TrendingUpDown className="size-3.5 text-primary" />
                </Button>
            </Can>
            <span className="font-mono text-sm font-bold text-foreground">{row.fg_code}</span>
        </div>
    );
}

function RowActions({ row, onReset }: { row: ResponseForecastDTO; onReset: (row: ResponseForecastDTO) => void }) {
    return (
        <Can perm={PERMISSIONS.forecast.adjust}>
            <Button
                variant="outline" size="sm"
                className="h-7 text-[10px] py-0 px-2 font-bold text-destructive hover:bg-destructive/10 border-destructive/25"
                onClick={() => onReset(row)}
            >
                Reset
            </Button>
        </Can>
    );
}

export function getForecastColumns({
    periods,
    onEditSafetyRatio,
    onRunRow,
    onResetRow,
}: {
    periods: Period[];
    onEditSafetyRatio: (row: ResponseForecastDTO) => void;
    onRunRow: (row: ResponseForecastDTO) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
}): ColumnDef<ResponseForecastDTO>[] {
    return [
        {
            id: "fg_code", enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Kode</span>,
            cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} />,
        },
        {
            id: "fg_name", enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama FG</span>,
            cell: ({ row }) => <span className="font-medium text-foreground">{row.original.fg_name}</span>,
        },
        {
            id: "sales-history",
            header: () => <span className="text-[9px] uppercase">Sales History</span>,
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
                    {periods.map((p) => (
                        <ForecastMonthCell key={`${p.year}-${p.month}`} period={p} row={row.original} />
                    ))}
                </div>
            ),
        },
        {
            id: "add_ss_ratio",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    %Safety
                    <FormulaHint
                        title="% Safety Stock"
                        formula="% Safety = (SS Qty ÷ Forecast Bulan 1) × 100"
                        description="SS Qty = Z-value × MAE × Faktor Lead Time. Klik nilai untuk tambah rasio manual."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <Can
                    perm={PERMISSIONS.forecast.adjust}
                    fallback={
                        <span className="text-[10px] font-black px-2 py-1 rounded-lg border min-w-10 inline-block text-center tabular-nums bg-muted text-muted-foreground border-border">
                            {row.original.safety_stock_summary?.safety_stock_ratio != null
                                ? `${row.original.safety_stock_summary.safety_stock_ratio.toFixed(1)}%`
                                : "-"}
                        </span>
                    }
                >
                    <button
                        type="button" onClick={() => onEditSafetyRatio(row.original)}
                        className="text-[10px] font-black px-2 py-1 rounded-lg border min-w-10 text-center tabular-nums bg-warning/10 text-warning border-warning/25 hover:bg-warning/10"
                    >
                        {row.original.safety_stock_summary?.safety_stock_ratio != null
                            ? `${row.original.safety_stock_summary.safety_stock_ratio.toFixed(1)}%`
                            : "-"}
                    </button>
                </Can>
            ),
        },
        {
            id: "total_forecast",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Fc
                    <FormulaHint
                        title="Total Forecast"
                        formula="Total Fc = Σ Final Forecast (sepanjang horizon)"
                        description="Akumulasi seluruh forecast bulanan sepanjang horizon yang ditampilkan."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.total_forecast.toFixed(0)}</span>,
        },
        {
            id: "safety_stock",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Safety Stok
                    <FormulaHint
                        title="Safety Stock Quantity"
                        formula="SS Qty = Z-value × MAE × Faktor Lead Time"
                        description="Faktor Lead Time = √(lead time ÷ 30) jika toggle 'Gunakan Lead Time' aktif, selain itu 1. MAE dari engine forecast."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.safety_stock.toFixed(0)}</span>,
        },
        {
            id: "total_demand",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Total Demand
                    <FormulaHint
                        title="Total Demand"
                        formula="Total Demand = Total Forecast + Safety Stock"
                        description="Angka acuan kebutuhan total: total forecast ditambah stok pengaman."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-destructive">{row.original.total_demand.toFixed(0)}</span>,
        },
        {
            id: "current_stock",
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.current_stock.toFixed(0)}</span>,
        },
        {
            id: "need_produce",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Need Prod.
                    <FormulaHint
                        title="Need Produce"
                        formula="Need Produce = max(0, Final Forecast Bulan 1 − Stok Saat Ini)"
                        description="Hanya dihitung untuk bulan pertama (bulan actionable); 0 jika belum actionable."
                    />
                </span>
            ),
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold tabular-nums text-warning">
                    {row.original.need_produce > 0 ? row.original.need_produce.toFixed(0) : "-"}
                </span>
            ),
        },
        {
            id: "actions", header: "AKSI",
            cell: ({ row }) => <RowActions row={row.original} onReset={onResetRow} />,
        },
    ];
}
