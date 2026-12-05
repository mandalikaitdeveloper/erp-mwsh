import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { isTopForecastRank } from "./forecast-group-colors";
import { cn } from "@/lib/utils";

export function ForecastGroupLabel({
    group,
    rank,
}: {
    group: ResponseForecastDTO["forecast_group"];
    rank?: number | null;
}) {
    const isTopRank = isTopForecastRank(rank);
    const name = group?.name ?? "Belum Dikelompokkan";
    const label = isTopRank ? `#${rank} ${name}` : name;

    return (
        <span
            className={cn(
                "inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-[9px] font-bold leading-none",
                isTopRank
                    ? "border-highlight/45 bg-highlight/18 text-highlight-foreground"
                    : group
                    ? "border-info/25 bg-info/10 text-info"
                    : "border-border bg-muted text-muted-foreground",
            )}
            title={`Grup Forecast: ${label}`}
        >
            {label}
        </span>
    );
}
