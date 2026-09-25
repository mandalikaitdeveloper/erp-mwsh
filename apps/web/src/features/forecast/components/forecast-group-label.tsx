import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { cn } from "@/lib/utils";

export function ForecastGroupLabel({
    group,
}: {
    group: ResponseForecastDTO["forecast_group"];
}) {
    const label = group?.name ?? "Belum Dikelompokkan";

    return (
        <span
            className={cn(
                "inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-[9px] font-bold leading-none",
                group
                    ? "border-info/25 bg-info/10 text-info"
                    : "border-border bg-muted text-muted-foreground",
            )}
            title={`Grup Forecast: ${label}`}
        >
            {label}
        </span>
    );
}
