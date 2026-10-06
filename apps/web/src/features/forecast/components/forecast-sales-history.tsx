import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { formatForecastPeriod, formatQty } from "./period-label";

type Period = { month: number; year: number };

export function SalesHistoryHeader({ start, months }: { start?: Period; months: number }) {
    const periods = start ? Array.from({ length: months }, (_, index) => {
        const date = new Date(start.year, start.month - 1 - months + index, 1);
        return { month: date.getMonth() + 1, year: date.getFullYear() };
    }) : [];
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-[9px] uppercase">Sales History ({months} bln)</span>
            <div className="flex items-center gap-2">
                {periods.map((period) => <span key={`${period.year}-${period.month}`} className="min-w-[64px] flex-1 rounded-md border border-info/25 bg-info/10 px-1 py-1 text-center text-[9px] font-medium leading-3 text-info normal-case">
                    {formatForecastPeriod(period.month, period.year)}
                </span>)}
            </div>
        </div>
    );
}

export function SalesHistoryValues({ history }: { history: ResponseForecastDTO["sales_history"] }) {
    return <div className="flex items-center gap-2">
        {history.map((entry) => <div key={`${entry.year}-${entry.month}`} aria-label={`Actual ${formatForecastPeriod(entry.month, entry.year)}`} className="flex h-7 min-w-[64px] flex-1 items-center justify-center rounded-md border border-info/25 bg-info/10">
            <span className="text-[10px] font-bold tabular-nums text-info">{formatQty(entry.actual_sales)}</span>
        </div>)}
    </div>;
}
