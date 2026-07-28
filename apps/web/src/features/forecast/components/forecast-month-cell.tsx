// apps/web/src/features/forecast/components/forecast-month-cell.tsx
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { AddRatioPopover } from "./add-ratio-popover";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Period = { month: number; year: number };

export function ForecastMonthCell({ period, row }: { period: Period; row: ResponseForecastDTO }) {
    const { has } = usePermissions();
    const canAdjust = has(PERMISSIONS.forecast.adjust);
    const found = row.monthly_data.find((m) => m.year === period.year && m.month === period.month);

    if (!found) {
        return (
            <div className="flex items-center justify-center min-w-[64px] h-9 rounded-md border border-transparent bg-muted/20">
                <span className="text-[10px] text-muted-foreground/50 italic">-</span>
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
        <TooltipContent side="top" className="w-56 p-3 flex flex-col gap-1">
            <p className="text-[10px] uppercase font-bold text-muted-foreground border-b pb-1">
                {String(period.month).padStart(2, "0")}/{period.year}
            </p>
            <div className="flex justify-between text-xs">
                <span>Base Forecast</span>
                <span className="font-mono">{found.base_forecast.toLocaleString("id-ID")}</span>
            </div>
            {found.actual_sales != null && (
                <div className="flex justify-between text-xs">
                    <span>Actual Sales</span>
                    <span className="font-mono text-blue-600">{found.actual_sales.toLocaleString("id-ID")}</span>
                </div>
            )}
            {found.model_used && (
                <div className="flex justify-between text-[10px] text-indigo-600 font-bold">
                    <span>Engine</span>
                    <span>{found.model_used.replace(/_/g, " ")}</span>
                </div>
            )}
            <div className="flex justify-between text-xs text-primary font-bold border-t pt-1">
                <span>Final Forecast</span>
                <span className="font-mono">{Math.round(finalFc).toLocaleString("id-ID")}</span>
            </div>
            {!locked && canAdjust && <p className="text-[9px] text-muted-foreground italic text-center">Klik untuk set Add Ratio</p>}
        </TooltipContent>
    );

    return (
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
    );
}
