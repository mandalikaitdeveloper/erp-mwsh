import type { ReactElement } from "react";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatForecastPeriod, formatForecastQty } from "@/features/forecast/components/period-label";
import { PERMISSIONS } from "@/shared/permissions";
import { othersCellValues } from "../others-cell-values";

type Period = { month: number; year: number };

export function OthersMonthCell({ row, period, readOnly, onEdit }: {
    row: ResponseForecastDTO;
    period: Period;
    readOnly: boolean;
    onEdit: (row: ResponseForecastDTO, period: Period) => void;
}) {
    const month = row.monthly_data.find((item) => item.month === period.month && item.year === period.year);
    const { input, allocated, net } = othersCellValues(month);
    const locked = month?.status === "FINALIZED";
    const periodLabel = formatForecastPeriod(period.month, period.year);
    const valuesLabel = `input ${formatForecastQty(input)}, alokasi stok ${formatForecastQty(allocated)}, net ${formatForecastQty(net)}`;
    const readLabel = month
        ? `Forecast ${row.fg_name} ${periodLabel}: ${valuesLabel}${locked ? ", periode sudah difinalisasi" : ""}`
        : `Forecast ${row.fg_name} ${periodLabel}: belum ada data`;
    const editLabel = `Ubah forecast ${row.fg_name} ${periodLabel}: ${month ? valuesLabel : "belum ada data"}`;
    const content = <span className={`text-[10px] font-bold tabular-nums ${month ? "" : "text-muted-foreground"}`}>{month ? formatForecastQty(input) : "—"}</span>;
    const withTooltip = (trigger: ReactElement) => month ? (
        <TooltipProvider><Tooltip delayDuration={300}>
            <TooltipTrigger asChild>{trigger}</TooltipTrigger>
            <TooltipContent variant="light" side="top">
                <div>Input forecast {formatForecastQty(input)}</div>
                <div>Alokasi stok {allocated > 0 ? "−" : ""}{formatForecastQty(allocated)}</div>
                <div>Forecast bersih (Net) {formatForecastQty(net)}</div>
                {locked && <div>Periode sudah difinalisasi</div>}
            </TooltipContent>
        </Tooltip></TooltipProvider>
    ) : trigger;
    const display = withTooltip(<div role="group" tabIndex={0} aria-label={readLabel} className="flex h-7 w-full items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{content}</div>);
    const edit = withTooltip(<Button variant="ghost" aria-label={editLabel} onClick={() => onEdit(row, period)} className="h-7 w-full bg-card p-0">{content}</Button>);
    return (
        <div className="flex min-w-[64px] flex-1 flex-col items-center">
            {readOnly || locked ? display : <Can perm={PERMISSIONS.forecast.adjust} fallback={display}>{edit}</Can>}
            {allocated > 0 && <div className="text-center text-[8px] tabular-nums">
                <div className="text-success">−Stok {formatForecastQty(allocated)}</div>
                <div className="font-bold text-foreground">Net {formatForecastQty(net)}</div>
            </div>}
        </div>
    );
}
