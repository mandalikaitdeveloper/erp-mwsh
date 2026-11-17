import type { ReactNode } from "react";
import { resolveForecastModel } from "@erp/shared/forecast/model-label";
import { formatForecastModelLabel } from "../model-label";

export function ForecastModelSummary({ showModel, months, children, labelPosition = "above" }: {
    showModel: boolean;
    months: Parameters<typeof resolveForecastModel>[0];
    children: ReactNode;
    /** "below" places the label under the content, like the name cell of the print. */
    labelPosition?: "above" | "below";
}) {
    const label = showModel ? formatForecastModelLabel(resolveForecastModel(months)) : null;
    if (!label) return children;
    const text = <span className="block w-0 min-w-full whitespace-normal [overflow-wrap:anywhere] text-xs font-medium leading-tight text-muted-foreground">{label}</span>;
    return (
        <div className="space-y-1">
            {labelPosition === "above" && text}
            {children}
            {labelPosition === "below" && text}
        </div>
    );
}
