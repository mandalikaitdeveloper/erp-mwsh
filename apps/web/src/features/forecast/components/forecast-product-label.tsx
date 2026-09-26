import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { ForecastGroupLabel } from "./forecast-group-label";

export function ForecastProductLabel({
    row,
}: {
    row: ResponseForecastDTO;
}) {
    const metadata = [
        row.fg_category ?? "Tanpa Kategori",
        row.fg_size == null ? "Tanpa Ukuran" : String(row.fg_size),
        row.fg_unit ?? "Tanpa UOM",
    ].join(" · ");

    return (
        <div className="flex min-w-44 flex-col items-start gap-1">
            <span className="text-sm font-bold leading-tight text-foreground">
                {row.fg_name}
            </span>
            <span className="text-[10px] font-medium leading-tight text-muted-foreground">
                {metadata}
            </span>
            <ForecastGroupLabel group={row.forecast_group} />
        </div>
    );
}
