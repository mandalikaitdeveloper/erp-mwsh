import type { ForecastHistoryContextDTO } from "@erp/shared/forecast/history/history-meta.schema";

export function archivedUrlPeriod(context: ForecastHistoryContextDTO): { horizon: number; po_months?: number } | null {
    if (context.state !== "COMPLETE") return null;
    return { horizon: context.horizon, ...(context.scope === "RM" && context.po_months !== null ? { po_months: context.po_months } : {}) };
}
