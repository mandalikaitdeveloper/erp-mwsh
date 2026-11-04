// apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatQuantity } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { AddRatioPopover } from "./add-ratio-popover";
import { formatForecastPeriod, formatForecastQty, formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

type Period = { month: number; year: number };

export function ForecastMonthCell({
    period,
    row,
    fgForecastActive = true,
    inTotalNeedHorizon = false,
    needBuy = false,
    readOnly = false,
}: {
    readOnly?: boolean;
    period: Period;
    row: ResponseForecastRmDTO;
    fgForecastActive?: boolean;
    inTotalNeedHorizon?: boolean;
    needBuy?: boolean;
}) {
    const { has } = usePermissions();
    const canAdjust = has(PERMISSIONS.forecastRm.adjust);
    const found = row.monthly_data.find((m) => m.year === period.year && m.month === period.month);

    if (!found) {
        return (
            <div className="flex min-w-[64px] flex-col items-center gap-1">
                <span className="text-[9px] font-medium text-muted-foreground">
                    {formatForecastPeriod(period.month, period.year)}
                </span>
                <div className="flex h-9 w-full items-center justify-center rounded-md border border-transparent bg-muted/20">
                    <span className="text-[10px] text-muted-foreground/50 italic">-</span>
                </div>
            </div>
        );
    }

    const locked = readOnly || found.status === "FINALIZED";
    const hasAddRatio = found.additional_ratio !== 0;
    const finalFc = found.final_forecast ?? found.base_forecast;
    const bufferQty = found.buffer_quantity ?? 0;
    const hasBuffer = bufferQty > 0;
    const bufferPct = formatQuantity(found.buffer_percentage ?? 0, 2);
    const TrendIcon = found.trend === "UP" ? ArrowUp : found.trend === "DOWN" ? ArrowDown : Minus;
    const trendColor = found.trend === "UP" ? "text-success" : found.trend === "DOWN" ? "text-destructive" : "text-muted-foreground";

    const cellContent = (
        <>
            <span className={cn("text-[10px] font-bold tabular-nums", needBuy ? "text-destructive" : hasAddRatio ? "text-primary" : "text-foreground")}>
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
            {hasBuffer && (
                <span className="absolute -bottom-1.5 -right-1.5 rounded-full bg-info px-1 text-[8px] font-black text-info-foreground">
                    B +{bufferPct}%
                </span>
            )}
        </>
    );
    const cellClassName = cn(
        "relative flex items-center justify-center gap-1.5 p-1 rounded-md border min-w-[64px] h-9",
        locked || !canAdjust ? "cursor-default" : "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        inTotalNeedHorizon
            ? "bg-warning/10 border-warning/25 hover:bg-warning/15"
            : hasAddRatio ? "bg-primary/5 border-primary/20" : "bg-card border-transparent hover:bg-muted/30",
    );
    const periodLabel = formatForecastPeriod(period.month, period.year);
    const interactiveCell = (
        <button
            type="button"
            aria-label={needBuy ? `NEED BUY Forecast ${periodLabel}` : `Ubah forecast ${row.rm_name} periode ${periodLabel}, nilai ${formatForecastQty(finalFc)}`}
            className={cellClassName}
        >
            {cellContent}
        </button>
    );
    const readOnlyCell = (
        <div
            aria-label={needBuy ? `NEED BUY Forecast ${periodLabel}` : undefined}
            className={cn(
                cellClassName,
                "hover:bg-card",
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
                    {found.is_actionable && fgForecastActive ? (
                        <>
                            <span className="text-muted-foreground">Safety Stock Ratio</span>
                            <span className="font-mono font-bold tabular-nums text-warning">{found.safety_stock_ratio >= 0 ? "+" : ""}{found.safety_stock_ratio}%</span>
                            <span className="text-muted-foreground">Add Safety Ratio</span>
                            <span className="font-mono font-bold tabular-nums text-warning">{found.add_ss_ratio >= 0 ? "+" : ""}{found.add_ss_ratio}%</span>
                        </>
                    ) : (
                        <p className="col-span-2 rounded-md border border-info/25 bg-info/10 px-2 py-1.5 text-[9px] leading-normal text-info">
                            {found.is_actionable
                                ? "Safety stock tidak aktif (FG Forecast nonaktif)."
                                : "Safety stock tidak berlaku untuk periode non-actionable."}
                        </p>
                    )}
                    <span className="text-muted-foreground">Manual Ratio</span>
                    <span className={cn("font-mono font-bold tabular-nums", found.additional_ratio >= 0 ? "text-success" : "text-destructive")}>{found.additional_ratio >= 0 ? "+" : ""}{found.additional_ratio}%</span>
                    {found.actual_sales != null && (
                        <>
                            <span className="text-muted-foreground">Actual Sales</span>
                            <span className="font-mono font-bold tabular-nums text-info">{formatQty(found.actual_sales)}</span>
                        </>
                    )}
                </div>

                {hasBuffer && (
                    <p className="rounded-md border border-info/25 bg-info/10 px-2 py-1.5 text-[9px] font-bold tabular-nums text-info">
                        {`Forecast ${formatForecastQty(finalFc - bufferQty)} + Buffer ${bufferPct}% (${formatForecastQty(bufferQty)}) = ${formatForecastQty(finalFc)}`}
                    </p>
                )}

                <div className="flex items-end justify-between border-t border-border pt-2">
                    <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Final Forecast</p>
                        {found.model_used && <p className="mt-0.5 text-[9px] font-bold text-info">Model {found.model_used.replace(/_/g, " ")}</p>}
                    </div>
                <span className="font-mono text-lg font-black tabular-nums text-primary">{formatForecastQty(finalFc)}</span>
                </div>
            </div>

            {!locked && canAdjust && (
                <div className="border-t border-border bg-muted/70 px-3 py-2 text-center text-[9px] font-medium text-muted-foreground">
                    Klik nilai untuk mengubah Add Ratio
                </div>
            )}
        </TooltipContent>
    );

    return (
        <div className="flex min-w-[64px] flex-col items-center gap-1">
            <span className="text-[9px] font-medium text-muted-foreground">
                {formatForecastPeriod(period.month, period.year)}
            </span>
            <TooltipProvider>
                <Tooltip delayDuration={300}>
                    {locked || !canAdjust ? (
                        <TooltipTrigger asChild>{readOnlyCell}</TooltipTrigger>
                    ) : (
                        <AddRatioPopover rm_slug={row.rm_slug} rm_name={row.rm_name} month={found}>
                            <TooltipTrigger asChild>{interactiveCell}</TooltipTrigger>
                        </AddRatioPopover>
                    )}
                    {tooltip}
                </Tooltip>
            </TooltipProvider>
        </div>
    );
}
