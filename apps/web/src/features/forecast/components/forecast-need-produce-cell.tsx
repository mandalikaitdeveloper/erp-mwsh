import { formatForecastPeriod, formatQty } from "./period-label";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

/**
 * Need Produce cell following the legacy display: production quantity when the
 * period still needs stock, otherwise the remaining stock plus how long it
 * lasts (both come from the read-time allocation projection).
 */
export function ForecastNeedProduceCell({ row }: { row: ResponseForecastDTO }) {
    if (row.need_produce > 0) {
        return (
            <span className="inline-flex items-center rounded-md border border-warning/25 bg-warning/10 px-2 py-1 font-mono text-xs font-bold tabular-nums text-warning">
                Produksi {formatQty(row.need_produce)}
            </span>
        );
    }
    return (
        <span className="inline-flex flex-col items-center rounded-md border border-success/20 bg-success/5 px-2 py-1 font-mono text-xs font-bold tabular-nums text-success">
            <span className="inline-flex items-center gap-1">
                ✓ {formatQty(row.stock_surplus)}
            </span>
            {row.stock_covered_until && (
                <span className="text-[9px] font-semibold leading-none">
                    s/d {formatForecastPeriod(row.stock_covered_until.month, row.stock_covered_until.year)}
                </span>
            )}
        </span>
    );
}
