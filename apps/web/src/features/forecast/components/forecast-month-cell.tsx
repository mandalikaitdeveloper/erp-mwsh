// apps/web/src/features/forecast/components/forecast-month-cell.tsx
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { AddRatioPopover } from "./add-ratio-popover";
import { formatForecastPeriod, formatForecastQty, formatQty } from "./period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Period = { month: number; year: number };

const periodLabelOf = (period: Period): string => formatForecastPeriod(period.month, period.year);

export function ForecastMonthCell({ period, row, showPeriod = true, safetyHighlighted = false, isFirstMonth = true, readOnly: archiveReadOnly = false }: {
    readOnly?: boolean;
    period: Period;
    row: ResponseForecastDTO;
    showPeriod?: boolean;
    safetyHighlighted?: boolean;
    /** True for the first month of the shown window (M1). Later months name M1 as the Gudang source. */
    isFirstMonth?: boolean;
}) {
    const { has } = usePermissions();
    const canAdjust = has(PERMISSIONS.forecast.adjust);
    const found = row.monthly_data.find((m) => m.year === period.year && m.month === period.month);

    if (!found) {
        return (
            <div className={cn("flex min-w-[64px] flex-col items-center gap-0.5", !showPeriod && "flex-1")}>
                {showPeriod && <span className="text-[9px] font-medium leading-3 text-muted-foreground">
                    {formatForecastPeriod(period.month, period.year)}
                </span>}
                <div className={cn("flex h-7 w-full items-center justify-center rounded-md border border-transparent bg-muted/20", safetyHighlighted && "border-success/25 bg-success/10")}>
                    <span className="text-[10px] text-muted-foreground/50 italic">-</span>
                </div>
            </div>
        );
    }

    const locked = found.status === "FINALIZED";
    const isPercentage = found.model_used === "PERCENTAGE";
    const readOnly = archiveReadOnly || locked || isPercentage || !canAdjust;
    const hasAddRatio = found.additional_ratio !== 0;
    const finalFc = found.final_forecast ?? found.base_forecast;
    const TrendIcon = found.trend === "UP" ? ArrowUp : found.trend === "DOWN" ? ArrowDown : Minus;
    const trendColor = found.trend === "UP" ? "text-success" : found.trend === "DOWN" ? "text-destructive" : "text-muted-foreground";

    // Safety Stock Toko + Gudang inside this month's forecast (every month with an addition). Shown under the cell, no hover needed.
    const safetyAddition = found.safety_addition ?? 0;
    const safetyAdditionNote = safetyAddition > 0 && (
        <span
            aria-label={`Forecast ${periodLabelOf(period)} sudah termasuk Safety Stock Toko ${formatForecastQty(row.safety_stock_outlet)} dan Gudang ${formatForecastQty(row.safety_stock_warehouse)}`}
            className="flex flex-col items-center whitespace-nowrap text-[8px] font-semibold leading-[10px] tabular-nums text-info"
        >
            <span>+Toko {formatForecastQty(row.safety_stock_outlet)}</span>
            <span>+Gudang {formatForecastQty(row.safety_stock_warehouse)}</span>
        </span>
    );

    const cellContent = (
        <>
            <span className={cn("text-[10px] font-bold tabular-nums", hasAddRatio ? "text-primary" : "text-foreground")}>
                {formatForecastQty(finalFc)}
            </span>
            <TrendIcon className={cn("size-3", trendColor)} />
            {hasAddRatio && (
                <span
                    className={cn(
                        "absolute -top-1.5 -right-1.5 text-[8px] font-black px-1 rounded-full text-primary-foreground",
                        found.additional_ratio > 0 ? "bg-success" : "bg-destructive",
                    )}
                >
                    {found.additional_ratio > 0 ? "+" : ""}{found.additional_ratio}%
                </span>
            )}
        </>
    );
    const cellClassName = cn(
        "relative flex items-center justify-center gap-1.5 p-1 rounded-md border min-w-[64px] h-7",
        readOnly ? "cursor-default" : "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        hasAddRatio ? "bg-primary/5 border-primary/20" : "bg-card border-transparent hover:bg-muted/30",
        safetyHighlighted && "border-success/25 bg-success/10 hover:bg-success/15",
    );
    const periodLabel = formatForecastPeriod(period.month, period.year);
    const interactiveCell = (
        <button
            type="button"
            aria-label={`Ubah forecast ${row.fg_name} periode ${periodLabel}, nilai ${formatForecastQty(finalFc)}`}
            className={cellClassName}
        >
            {cellContent}
        </button>
    );
    const readOnlyCell = (
        <div
            tabIndex={0}
            aria-label={`Forecast ${row.fg_name} periode ${periodLabel}, nilai ${formatForecastQty(finalFc)}`}
            className={cn(
                cellClassName,
                !safetyHighlighted && "hover:bg-card",
            )}
        >
            {cellContent}
        </div>
    );

    const tooltip = (
        <TooltipContent side="top" sideOffset={8} variant="light" className="w-72 overflow-hidden p-0 text-left">
            <div className="flex items-center justify-between border-b border-border bg-muted/70 px-3 py-2.5">
                <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Periode Forecast</p>
                    <p className="mt-0.5 text-xs font-bold text-foreground">{formatForecastPeriod(period.month, period.year)}</p>
                </div>
                {found.status && (
                    <span
                        className={cn(
                            "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                            found.status === "FINALIZED" && "border-success/25 bg-success/10 text-success",
                            found.status === "ADJUSTED" && "border-warning/25 bg-warning/10 text-warning",
                            found.status === "DRAFT" && "border-border bg-muted text-foreground",
                        )}
                    >
                        {found.status}
                    </span>
                )}
            </div>

            <div className="space-y-2 px-3 py-3">
                <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[10px]">
                    <span className="text-muted-foreground">Base Forecast</span>
                    <span className="font-mono font-bold tabular-nums text-foreground">{formatQty(found.base_forecast)}</span>
                    {safetyAddition > 0 && (
                        <>
                            <span className="text-muted-foreground">Safety Stock Toko</span>
                            <span className="font-mono font-bold tabular-nums text-info">+{formatQty(row.safety_stock_outlet)}</span>
                            <span className="text-muted-foreground">{`Safety Stock Gudang (${row.safety_stock_warehouse_percentage}% × Sales M−1${isFirstMonth ? "" : ", nilai M1"})`}</span>
                            <span className="font-mono font-bold tabular-nums text-info">+{formatQty(row.safety_stock_warehouse)}</span>
                        </>
                    )}
                    {(!isPercentage || safetyAddition > 0) && (
                        <>
                            <span className="text-muted-foreground">Forecast sebelum stok</span>
                            <span className="font-mono font-bold tabular-nums text-foreground">{found.gross_forecast == null ? "—" : formatQty(found.gross_forecast)}</span>
                        </>
                    )}
                    <span className="text-muted-foreground">Alokasi stok</span>
                    <span className="font-mono font-bold tabular-nums text-success">{formatQty(Math.max(0, (found.gross_forecast ?? found.base_forecast) - finalFc))}</span>
                    {isPercentage ? (
                        <p className="col-span-2 rounded-md border border-info/25 bg-info/10 px-2 py-1.5 text-[9px] leading-normal text-info">
                            Gross demand mengikuti growth dan pembagian EDAR sesuai role. Need Produce mengurangi stok dari M1; jika stok cukup, sisanya dialokasikan lagi mulai M1. Trend mengikuti gross demand. Safety Stock FC disimpan terpisah; Safety Stock Toko dan Gudang masuk setiap bulan Forecast Percentage, nilainya sama dengan M1.
                        </p>
                    ) : found.is_actionable ? (
                        <>
                            <span className="text-muted-foreground">Safety Stock Ratio</span>
                            <span className="font-mono font-bold tabular-nums text-warning">{found.safety_stock_ratio >= 0 ? "+" : ""}{found.safety_stock_ratio}%</span>
                            <span className="text-muted-foreground">Add Safety Ratio</span>
                            <span className="font-mono font-bold tabular-nums text-warning">{found.add_ss_ratio >= 0 ? "+" : ""}{found.add_ss_ratio}%</span>
                        </>
                    ) : (
                        <p className="col-span-2 rounded-md border border-info/25 bg-info/10 px-2 py-1.5 text-[9px] leading-normal text-info">
                            Safety stock tidak berlaku untuk periode non-actionable.
                        </p>
                    )}
                    {!isPercentage && (
                        <>
                            <span className="text-muted-foreground">Manual Ratio</span>
                            <span className={cn("font-mono font-bold tabular-nums", found.additional_ratio >= 0 ? "text-success" : "text-destructive")}>{found.additional_ratio >= 0 ? "+" : ""}{found.additional_ratio}%</span>
                        </>
                    )}
                    {found.actual_sales != null && (
                        <>
                            <span className="text-muted-foreground">Actual Sales</span>
                            <span className="font-mono font-bold tabular-nums text-info">{formatQty(found.actual_sales)}</span>
                        </>
                    )}
                </div>

                <div className="flex items-end justify-between border-t border-border pt-2">
                    <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Final Forecast</p>
                        {found.model_used && <p className="mt-0.5 text-[9px] font-bold text-info">{isPercentage ? "Percentage" : `Model ${found.model_used.replace(/_/g, " ")}`}</p>}
                    </div>
                <span className="font-mono text-lg font-black tabular-nums text-primary">{formatForecastQty(finalFc)}</span>
                </div>
            </div>

            {isPercentage && !locked && (
                <div className="border-t border-border bg-muted/70 px-3 py-2 text-center text-[9px] font-medium leading-3 text-muted-foreground">
                    Ubah growth atau EDAR lalu jalankan ulang untuk memperbarui forecast.
                </div>
            )}
            {!readOnly && (
                <div className="border-t border-border bg-muted/70 px-3 py-2 text-center text-[9px] font-medium leading-3 text-muted-foreground">
                    Klik nilai untuk mengubah Add Ratio
                </div>
            )}
        </TooltipContent>
    );

    return (
        <div className={cn("flex min-w-[64px] flex-col items-center gap-0.5", !showPeriod && "flex-1")}>
            {showPeriod && <span className="text-[9px] font-medium leading-3 text-muted-foreground">
                {formatForecastPeriod(period.month, period.year)}
            </span>}
            <TooltipProvider>
                <Tooltip delayDuration={300}>
                    {readOnly ? (
                        <TooltipTrigger asChild>{readOnlyCell}</TooltipTrigger>
                    ) : (
                        <AddRatioPopover fg_slug={row.fg_slug} fg_name={row.fg_name} month={found}>
                            <TooltipTrigger asChild>{interactiveCell}</TooltipTrigger>
                        </AddRatioPopover>
                    )}
                    {tooltip}
                </Tooltip>
            </TooltipProvider>
            {safetyAdditionNote}
        </div>
    );
}
