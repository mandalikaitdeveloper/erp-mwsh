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
    const label = `${readOnly ? "Forecast" : "Ubah forecast"} ${row.fg_name} ${formatForecastPeriod(period.month, period.year)}: input ${formatForecastQty(input)}, alokasi stok ${formatForecastQty(allocated)}, net ${formatForecastQty(net)}`;
    const content = <span className="text-[10px] font-bold tabular-nums">{formatForecastQty(input)}</span>;
    const display = <span aria-label={label} className="flex h-7 w-full items-center justify-center">{content}</span>;
    return (
        <div className="flex min-w-[64px] flex-1 flex-col items-center">
            <TooltipProvider><Tooltip delayDuration={300}>
                <TooltipTrigger asChild>
                    <span className="w-full">
                        {readOnly ? display : <Can perm={PERMISSIONS.forecast.adjust} fallback={display}>
                            <Button variant="ghost" disabled={locked} aria-label={label} onClick={() => onEdit(row, period)} className="h-7 w-full bg-card p-0 disabled:opacity-100">{content}</Button>
                        </Can>}
                    </span>
                </TooltipTrigger>
                <TooltipContent variant="light" side="top">
                    <div>Input forecast {formatForecastQty(input)}</div>
                    <div>Alokasi stok −{formatForecastQty(allocated)}</div>
                    <div>Forecast bersih (Net) {formatForecastQty(net)}</div>
                    {locked && <div>Periode sudah difinalisasi</div>}
                </TooltipContent>
            </Tooltip></TooltipProvider>
            {allocated > 0 && <div className="text-center text-[8px] tabular-nums">
                <div className="text-success">−Stok {formatForecastQty(allocated)}</div>
                <div className="font-bold text-foreground">Net {formatForecastQty(net)}</div>
            </div>}
        </div>
    );
}
