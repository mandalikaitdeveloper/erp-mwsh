// apps/web/src/features/forecast/components/forecast-month-cell.tsx
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { AddRatioPopover } from "./add-ratio-popover";
import { formatForecastPeriod } from "./period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Period = { month: number; year: number };

export function ForecastMonthCell({ period, row }: { period: Period; row: ResponseForecastDTO }) {
    const { has } = usePermissions();
    const canAdjust = has(PERMISSIONS.forecast.adjust);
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

    const locked = found.status === "FINALIZED";
    const hasAddRatio = found.additional_ratio !== 0;
    const finalFc = found.final_forecast ?? found.base_forecast;
    const TrendIcon = found.trend === "UP" ? ArrowUp : found.trend === "DOWN" ? ArrowDown : Minus;
    const trendColor = found.trend === "UP" ? "text-emerald-600" : found.trend === "DOWN" ? "text-rose-600" : "text-muted-foreground";

    const cell = (
        <div
            className={cn(
                "relative flex items-center justify-center gap-1.5 p-1 rounded-md border min-w-[64px] h-9",
                locked || !canAdjust ? "cursor-default" : "cursor-pointer",
                hasAddRatio ? "bg-primary/5 border-primary/20" : "bg-white border-transparent hover:bg-muted/30",
            )}
        >
            <span className={cn("text-[10px] font-bold tabular-nums", hasAddRatio ? "text-primary" : "text-slate-900")}>
                {Math.round(finalFc).toLocaleString("id-ID")}
            </span>
            <TrendIcon className={cn("size-3", trendColor)} />
            {hasAddRatio && (
                <span
                    className={cn(
                        "absolute -top-1.5 -right-1.5 text-[8px] font-black px-1 rounded-full text-white",
                        found.additional_ratio > 0 ? "bg-emerald-500" : "bg-rose-500",
                    )}
                >
                    {found.additional_ratio > 0 ? "+" : ""}{found.additional_ratio}%
                </span>
            )}
        </div>
    );

    const tooltip = (
        <TooltipContent side="top" sideOffset={8} variant="light" className="w-72 overflow-hidden p-0 text-left">
            <div className="flex items-center justify-between border-b border-border bg-slate-50/70 px-3 py-2.5">
                <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Periode Forecast</p>
                    <p className="mt-0.5 text-xs font-bold text-foreground">{formatForecastPeriod(period.month, period.year)}</p>
                </div>
                {found.status && (
                    <span
                        className={cn(
                            "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                            found.status === "FINALIZED" && "border-emerald-200 bg-emerald-50 text-emerald-700",
                            found.status === "ADJUSTED" && "border-amber-200 bg-amber-50 text-amber-700",
                            found.status === "DRAFT" && "border-slate-200 bg-slate-50 text-slate-600",
                        )}
                    >
                        {found.status}
                    </span>
                )}
            </div>

            <div className="space-y-2 px-3 py-3">
                <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[10px]">
                    <span className="text-muted-foreground">Base Forecast</span>
                    <span className="font-mono font-bold tabular-nums text-foreground">{found.base_forecast.toLocaleString("id-ID")}</span>
                    <span className="text-muted-foreground">Safety Stock Ratio</span>
                    <span className="font-mono font-bold tabular-nums text-amber-700">{found.safety_stock_ratio >= 0 ? "+" : ""}{found.safety_stock_ratio}%</span>
                    <span className="text-muted-foreground">Add Safety Ratio</span>
                    <span className="font-mono font-bold tabular-nums text-amber-700">{found.add_ss_ratio >= 0 ? "+" : ""}{found.add_ss_ratio}%</span>
                    <span className="text-muted-foreground">Manual Ratio</span>
                    <span className={cn("font-mono font-bold tabular-nums", found.additional_ratio >= 0 ? "text-emerald-700" : "text-rose-700")}>{found.additional_ratio >= 0 ? "+" : ""}{found.additional_ratio}%</span>
                    {found.actual_sales != null && (
                        <>
                            <span className="text-muted-foreground">Actual Sales</span>
                            <span className="font-mono font-bold tabular-nums text-blue-700">{found.actual_sales.toLocaleString("id-ID")}</span>
                        </>
                    )}
                </div>

                <div className="flex items-end justify-between border-t border-border pt-2">
                    <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Final Forecast</p>
                        {found.model_used && <p className="mt-0.5 text-[9px] font-bold text-purple-700">Model {found.model_used.replace(/_/g, " ")}</p>}
                    </div>
                    <span className="font-mono text-lg font-black tabular-nums text-primary">{Math.round(finalFc).toLocaleString("id-ID")}</span>
                </div>
            </div>

            {!locked && canAdjust && (
                <div className="border-t border-border bg-slate-50/70 px-3 py-2 text-center text-[9px] font-medium text-muted-foreground">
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
                        <TooltipTrigger asChild><div>{cell}</div></TooltipTrigger>
                    ) : (
                        <AddRatioPopover fg_id={row.fg_id} fg_name={row.fg_name} month={found}>
                            <TooltipTrigger asChild><div>{cell}</div></TooltipTrigger>
                        </AddRatioPopover>
                    )}
                    {tooltip}
                </Tooltip>
            </TooltipProvider>
        </div>
    );
}
