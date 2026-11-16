import type { ReactNode } from "react";
import { resolveForecastModel } from "@erp/shared/forecast/model-label";
import { formatForecastModelLabel } from "../model-label";

export function ForecastModelSummary({ showModel, months, children }: {
    showModel: boolean;
    months: Parameters<typeof resolveForecastModel>[0];
    children: ReactNode;
}) {
    const label = showModel ? formatForecastModelLabel(resolveForecastModel(months)) : null;
    if (!label) return children;
    return (
        <div className="space-y-1">
            <span className="block w-0 min-w-full whitespace-normal [overflow-wrap:anywhere] text-xs font-medium leading-tight text-muted-foreground">{label}</span>
            {children}
        </div>
    );
}
