import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatForecastPeriod, formatQty } from "./period-label";
import {
    formatMom, SALES_HISTORY_VIEW_OPTIONS, visibleSalesHistory, type SalesHistoryView,
} from "../sales-history-view";

type Period = { month: number; year: number };

const isView = (value: number): value is SalesHistoryView => SALES_HISTORY_VIEW_OPTIONS.some((option) => option === value);

/**
 * `months` is the display filter (how many months show), never the calculation window.
 * `calculationLabel` states the months the calculation reads (Forecast Settings).
 */
export function SalesHistoryHeader({ start, months, calculationLabel, onMonthsChange }: {
    start?: Period;
    months: number;
    calculationLabel?: string;
    onMonthsChange?: (months: SalesHistoryView) => void;
}) {
    const periods = start ? Array.from({ length: months }, (_, index) => {
        const date = new Date(start.year, start.month - 1 - months + index, 1);
        return { month: date.getMonth() + 1, year: date.getFullYear() };
    }) : [];
    return (
        // The month chips set the column width. The title row and the label take no intrinsic width
        // (w-0 + min-w-full), so a long label wraps instead of stretching the column.
        <div className="inline-flex flex-col gap-1">
            <div className="flex w-0 min-w-full items-center justify-between gap-1">
                <span className="text-[9px] uppercase">Sales History · MoM</span>
                {onMonthsChange && (
                    <Select value={String(months)} onValueChange={(value) => { const next = Number(value); if (isView(next)) onMonthsChange(next); }}>
                        <SelectTrigger size="sm" aria-label="Jumlah bulan Sales History yang ditampilkan" className="h-5 gap-0.5 px-1.5 py-0 text-[9px] font-semibold normal-case data-[size=sm]:h-5">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {SALES_HISTORY_VIEW_OPTIONS.map((option) => (
                                <SelectItem key={option} value={String(option)} className="text-xs">{option} bln</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>
            {calculationLabel && <span className="w-0 min-w-full whitespace-normal text-[9px] font-medium normal-case leading-3 text-muted-foreground">{calculationLabel}</span>}
            <div className="flex items-center gap-2">
                {periods.map((period) => <span key={`${period.year}-${period.month}`} className="w-[64px] shrink-0 rounded-md border border-info/25 bg-info/10 px-1 py-1 text-center text-[9px] font-medium leading-3 text-info normal-case">
                    {formatForecastPeriod(period.month, period.year)}
                </span>)}
            </div>
        </div>
    );
}

/** Shows the last `months` entries. The API sends one more month, so the first shown month has a MoM. */
export function SalesHistoryValues({ history, months }: { history: ResponseForecastDTO["sales_history"]; months?: number }) {
    const cells = visibleSalesHistory(history, months ?? history.length);
    return <div className="inline-flex items-start gap-2">
        {cells.map((entry) => {
            const period = formatForecastPeriod(entry.month, entry.year);
            return <div key={`${entry.year}-${entry.month}`} className="flex w-[64px] shrink-0 flex-col items-center gap-0.5">
                <div aria-label={`Actual ${period}`} className="flex h-7 w-full items-center justify-center rounded-md border border-info/25 bg-info/10">
                    <span className="text-[10px] font-bold tabular-nums text-info">{formatQty(entry.actual_sales)}</span>
                </div>
                <span
                    aria-label={`MoM ${period}`}
                    className={cn("whitespace-nowrap text-[9px] font-semibold leading-3 tabular-nums",
                        entry.mom === null || entry.mom === 0 ? "text-muted-foreground" : entry.mom > 0 ? "text-success" : "text-destructive")}
                >
                    {formatMom(entry.mom)}
                </span>
            </div>;
        })}
    </div>;
}
