import { SalesHistoryHeader, SalesHistoryValues } from "./forecast-sales-history";
import { applyForecastRowColors } from "./forecast-group-colors";
// apps/web/src/features/forecast/components/columns.tsx
import type { ColumnDef } from "@tanstack/react-table";
import { TrendingUpDown, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastPeriodsHeader } from "./forecast-periods-header";
import { ForecastMonthCell } from "./forecast-month-cell";
import { getMutableSafetyAnchor } from "./safety-ratio-state";
import { formatForecastQty, formatQty } from "./period-label";
import { ForecastProductLabel } from "./forecast-product-label";
import { getPercentageColumns } from "./forecast-percentage-columns";
import { ForecastNeedProduceCell } from "./forecast-need-produce-cell";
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
    showGrowth = false,
    showPercentages = false,
    growthByPeriod,
    growthLoading = false,
    safetyWindowMonths,
    groupColors,
    readOnly = false,
}: {
    readOnly?: boolean;
    periods: Period[];
    fgForecastActive?: boolean;
    onEditSafetyRatio: (row: ResponseForecastDTO) => void;
    onRunRow: (row: ResponseForecastDTO) => void;
    onResetRow: (row: ResponseForecastDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
    salesHistoryMonths?: number;
    showGrowth?: boolean;
    showPercentages?: boolean;
    growthByPeriod?: ReadonlyMap<string, number | null>;
    growthLoading?: boolean;
    safetyWindowMonths?: number;
    groupColors?: ReadonlyMap<string, string>;
}): ColumnDef<ResponseForecastDTO>[] {
    const sortProps = { activeSortBy: sortBy, activeSortOrder: sortOrder, onSort: onSort ?? (() => {}) };
    // When nonaktif, return minimal 3-column set for audit only
    const showFull = fgForecastActive !== false;
    if (!showFull) {
        return applyForecastRowColors([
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
                cell: ({ row }) => <ForecastProductLabel row={row.original} showGroup={false} />,
            },
            {
                id: "sales-history",
                header: () => <SalesHistoryHeader start={periods[0]} months={salesHistoryMonths} />,
                cell: ({ row }) => <SalesHistoryValues history={row.original.sales_history} />,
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
        ], groupColors);
    }

    const columns: ColumnDef<ResponseForecastDTO>[] = [
        {
            id: "fg_code", enableHiding: false,
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    <SortableHeader label="Kode" sortKey="code" {...sortProps} />
                </span>
            ),
            cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} fgForecastActive={!readOnly} />,
        },
        {
            id: "fg_name", enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama FG</span>,
            cell: ({ row }) => <ForecastProductLabel row={row.original} showGroup={false} />,
        },
        ...(showPercentages ? getPercentageColumns() : []),
        {
            id: "sales-history",
            header: () => <SalesHistoryHeader start={periods[0]} months={salesHistoryMonths} />,
            cell: ({ row }) => <SalesHistoryValues history={row.original.sales_history} />,
        },
        {
            id: "forecast-values",
            header: () => showGrowth ? <ForecastPeriodsHeader periods={periods} growthByPeriod={growthByPeriod} loading={growthLoading} safetyWindowMonths={safetyWindowMonths} /> : <span className="text-[9px] uppercase">Forecast</span>,
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {periods.map((p, index) => (
                        <ForecastMonthCell key={`${p.year}-${p.month}`} period={p} row={row.original}
                            readOnly={readOnly} showPeriod={!showGrowth} safetyHighlighted={showGrowth && safetyWindowMonths !== undefined && index < safetyWindowMonths} />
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
                if (readOnly || !canEdit) return value;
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
                        formula={`MODEL: SS Qty = Z-value × MAE × Faktor Lead Time. Percentage: SS Qty = rata-rata net requirement jendela safety × safety percentage ÷ 100. Horizon Safety = ${safetyWindowMonths === undefined ? "belum dimuat" : `${safetyWindowMonths} bulan`} (Forecast Settings).`}
                        description={`Horizon Safety: ${safetyWindowMonths === undefined ? "belum dimuat" : `${safetyWindowMonths} bulan`} dari Forecast Settings. Percentage: window mulai bulan acuan, dibatasi periode tersedia; rata-rata net requirement × %Safety ÷ 100. MODEL: Z-value × MAE × faktor lead time. Perubahan pengaturan diterapkan saat forecast dijalankan ulang.`}
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-success">{formatForecastQty(row.original.safety_stock)}</span>,
        },
        {
            id: "safety_stock_outlet",
            accessorKey: "safety_stock_outlet",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase whitespace-nowrap">
                    Safety Stock Outlet
                    <FormulaHint
                        title="Safety Stock Outlet · layanan 80%"
                        formula="Σ outlet CEIL(SD Sales mingguan × 0,8416212336)"
                        description="Total seluruh outlet per FG dari Sales bulan sebelum periode awal Forecast (M−1). Minggu Senin–Minggu mengikuti bulan pemilik hari Kamis, sebanyak 4 atau 5 minggu. Layanan tetap 80%; satuan unit FG. Nilai ini ditampilkan terpisah dari Safety Stock Forecast."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums">{formatForecastQty(row.original.safety_stock_outlet)} unit</span>,
            size: 180,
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
                        formula="Produce = Maks(0, Forecast M1 sebelum stok − Stock SO)"
                        description="Angka hijau adalah sisa stok setelah perhitungan Need Produce. Sisa tersebut dialokasikan lagi mulai Forecast M1 sampai Mn; label menunjukkan bulan terakhir yang tercukupi penuh."
                    />
                </span>
            ),
            cell: ({ row }) => <ForecastNeedProduceCell row={row.original} />,
        },
        {
            id: "actions", header: "AKSI",
            cell: ({ row }) => <RowActions row={row.original} onReset={onResetRow} />,
        },
    ];
    return applyForecastRowColors(columns.filter((column) => (!readOnly || column.id !== "actions") && (!showPercentages || column.id !== "add_ss_ratio")), groupColors);
}
