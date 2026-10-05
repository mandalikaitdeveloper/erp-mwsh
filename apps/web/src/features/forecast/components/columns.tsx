import { forecastNeedProduce } from "./need-produce";
// apps/web/src/features/forecast/components/columns.tsx
import type { ColumnDef } from "@tanstack/react-table";
import { TrendingUpDown, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastMonthCell } from "./forecast-month-cell";
import { getMutableSafetyAnchor } from "./safety-ratio-state";
import { formatForecastPeriod, formatForecastQty, formatQty } from "./period-label";
import { ForecastProductLabel } from "./forecast-product-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Period = { month: number; year: number };

// Header "?" icon — hover/tap reveals the formula behind a computed column.
// Formulas below are copied verbatim from forecast.service.ts (safety-stock
// block) — keep in sync if the engine formula changes.
function FormulaHint({ title, formula, description }: { title: string; formula: string; description?: string }) {
    return (
        <Tooltip delayDuration={150}>
            <TooltipTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Lihat formula ${title}`}
                    className="size-5 cursor-help rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"
                >
                    <CircleHelp className="size-3" />
                </Button>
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

export function SkuCell({
    row,
    onRun,
    fgForecastActive,
}: {
    row: ResponseForecastDTO;
    onRun: (row: ResponseForecastDTO) => void;
    fgForecastActive: boolean;
}) {
    return (
        <div className="flex items-center gap-2">
            {fgForecastActive && <Can perm={PERMISSIONS.forecast.run}>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="outline" size="icon" className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20"
                            onClick={() => onRun(row)}
                        >
                            <TrendingUpDown className="size-3.5 text-primary" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Run Forecast FG ini</TooltipContent>
                </Tooltip>
            </Can>}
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
    fgForecastActive,
    onEditSafetyRatio,
    onRunRow,
    onResetRow,
    sortBy,
    sortOrder,
    onSort,
    salesHistoryMonths = 3,
}: {
    periods: Period[];
    fgForecastActive?: boolean;
    onEditSafetyRatio: (row: ResponseForecastDTO) => void;
    onRunRow: (row: ResponseForecastDTO) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
    salesHistoryMonths?: number;
}): ColumnDef<ResponseForecastDTO>[] {
    const sortProps = { activeSortBy: sortBy, activeSortOrder: sortOrder, onSort: onSort ?? (() => {}) };
    // When nonaktif, return minimal 3-column set for audit only
    const showFull = fgForecastActive !== false;
    if (!showFull) {
        return [
            {
                id: "fg_code", enableHiding: false,
                header: () => (
                    <span className="flex items-center gap-1 text-[9px] uppercase">
                        <SortableHeader label="Kode" sortKey="code" {...sortProps} />
                    </span>
                ),
                cell: ({ row }) => (
                    <span className="font-mono text-sm font-bold text-foreground">
                        {row.original.fg_code}
                    </span>
                ),
            },
            {
                id: "fg_name", enableHiding: false,
                header: () => <span className="text-[9px] uppercase">Nama FG</span>,
                cell: ({ row }) => <ForecastProductLabel row={row.original} />,
            },
            {
                id: "sales-history",
                header: () => <span className="text-[9px] uppercase">Sales History ({salesHistoryMonths} bln)</span>,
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
                id: "mape",
                header: () => <span className="text-[9px] uppercase">MAPE</span>,
                cell: ({ row }) => (
                    <span className="font-bold tabular-nums text-foreground">
                        {row.original.mape == null ? "-" : `${row.original.mape.toFixed(2)}%`}
                    </span>
                ),
            },
        ];
    }

    return [
        {
            id: "fg_code", enableHiding: false,
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    <SortableHeader label="Kode" sortKey="code" {...sortProps} />
                </span>
            ),
            cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} fgForecastActive />,
        },
        {
            id: "fg_name", enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama FG</span>,
            cell: ({ row }) => <ForecastProductLabel row={row.original} />,
        },
        {
            id: "sales-history",
            header: () => <span className="text-[9px] uppercase">Sales History ({salesHistoryMonths} bln)</span>,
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
                        formula="MODEL: % Safety = (SS Qty ÷ Forecast Bulan 1) × 100. Percentage: rasio sistem = 0; SS Qty memakai safety percentage FG."
                        description="MODEL: SS Qty = Z-value × MAE × Faktor Lead Time; rasio manual dapat diubah. Percentage: SS Qty = rata-rata net requirement pada jendela safety × safety percentage ÷ 100; penyesuaian manual tidak tersedia."
                    />
                </span>
            ),
            cell: ({ row }) => {
                const anchor = periods[0];
                const systemRatio =
                    row.original.safety_stock_summary?.safety_stock_ratio;
                const manualRatio = row.original.add_ss_ratio;
                const canEdit = anchor
                    ? getMutableSafetyAnchor(
                          row.original,
                          anchor.month,
                          anchor.year,
                      ) !== null
                    : false;
                const display = (
                    <span className="flex flex-col items-center gap-0.5 text-[9px] leading-tight tabular-nums">
                        <span className="flex items-center gap-1">
                            <span className="text-[8px] font-semibold uppercase text-muted-foreground">System</span>
                            <span className="font-bold text-foreground">
                                {systemRatio == null ? "-" : `${systemRatio.toFixed(1)}%`}
                            </span>
                        </span>
                        {manualRatio !== 0 && (
                            <span className="flex items-center gap-1">
                                <span className="text-[8px] font-semibold uppercase text-muted-foreground">Manual</span>
                                <span className="font-bold text-warning">
                                    {manualRatio.toFixed(1)}%
                                </span>
                            </span>
                        )}
                    </span>
                );
                const content =
                    systemRatio == null ? (
                        display
                    ) : (
                        <Tooltip delayDuration={150}>
                            <TooltipTrigger asChild>
                                <span className="cursor-help">{display}</span>
                            </TooltipTrigger>
                            <TooltipContent variant="light" side="top" className="w-56 space-y-1 p-3">
                                <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">
                                    Rincian % Safety
                                </p>
                                <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-muted-foreground">Sistem</span>
                                    <span className="font-bold tabular-nums text-foreground">{systemRatio.toFixed(1)}%</span>
                                </div>
                                <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-muted-foreground">Manual</span>
                                    <span className="font-bold tabular-nums text-warning">
                                        {manualRatio >= 0 ? "+" : ""}
                                        {manualRatio.toFixed(1)}%
                                    </span>
                                </div>
                            </TooltipContent>
                        </Tooltip>
                    );
                const value = (
                    <span className="inline-flex min-w-24 justify-center rounded-md border border-border bg-muted px-2 py-1 text-center text-muted-foreground">
                        {content}
                    </span>
                );
                if (!canEdit) return value;
                return (
                    <Can
                    perm={PERMISSIONS.forecast.adjust}
                    fallback={value}
                >
                    <button
                        type="button"
                        aria-label={`Edit Tambahan Safety ${manualRatio.toFixed(1)}%`}
                        onClick={() => onEditSafetyRatio(row.original)}
                        className="inline-flex min-w-24 justify-center rounded-md border border-warning/25 bg-warning/10 px-2 py-1 text-center text-warning hover:bg-warning/10"
                    >
                        {content}
                    </button>
                    </Can>
                );
            },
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
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatForecastQty(row.original.total_forecast)}</span>,
        },
        {
            id: "safety_stock",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Safety Stok
                    <FormulaHint
                        title="Safety Stock Quantity"
                        formula="MODEL: SS Qty = Z-value × MAE × Faktor Lead Time. Percentage: SS Qty = rata-rata net requirement jendela safety × safety percentage ÷ 100."
                        description="MODEL: Faktor Lead Time = √(lead time ÷ 30) jika toggle Gunakan Lead Time aktif, selain itu 1. Percentage: SS Qty = rata-rata net requirement pada jendela safety × safety percentage ÷ 100; tidak memakai MAE."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatForecastQty(row.original.safety_stock)}</span>,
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
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-destructive">{formatForecastQty(row.original.total_demand)}</span>,
        },
        {
            id: "current_stock",
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{formatQty(row.original.current_stock)}</span>,
        },
        {
            id: "need_produce",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    <SortableHeader label="Need Prod." sortKey="need_produce" {...sortProps} />
                    <FormulaHint
                        title="Need Produce"
                        formula="Percentage: Final Forecast Bulan 1 (net). MODEL: Final Forecast Bulan 1 − Stok Saat Ini"
                        description="Nilai positif menunjukkan kebutuhan produksi; nilai negatif menunjukkan stok masih tersisa."
                    />
                </span>
            ),
            cell: ({ row }) => {
                const anchor = periods[0] ? row.original.monthly_data.find((month) => month.month === periods[0]?.month && month.year === periods[0]?.year) : undefined;
                const needProduce = forecastNeedProduce(anchor, row.original.current_stock, row.original.need_produce);
                const label = needProduce > 0
                    ? `Produksi ${formatQty(needProduce)}`
                    : needProduce < 0
                        ? `Sisa ${formatQty(Math.abs(needProduce))}`
                        : "0";
                return (
                    <span className={`inline-flex items-center rounded-md border px-2 py-1 font-mono text-xs font-bold tabular-nums ${needProduce > 0 ? "border-destructive/20 bg-destructive/5 text-destructive" : needProduce < 0 ? "border-success/20 bg-success/5 text-success" : "border-border bg-muted text-muted-foreground"}`}>
                        {label}
                    </span>
                );
            },
        },
        {
            id: "actions", header: "AKSI",
            cell: ({ row }) => <RowActions row={row.original} onReset={onResetRow} />,
        },
    ];
}
