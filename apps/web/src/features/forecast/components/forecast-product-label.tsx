import { formatProductSize } from "@/lib/utils/product-size";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { ForecastGroupLabel } from "./forecast-group-label";

export function ForecastProductLabel({
    row,
    showGroup = true,
}: {
    row: ResponseForecastDTO;
    showGroup?: boolean;
}) {
    const isTopGroup = row.forecast_group && row.forecast_group_rank != null
        && row.forecast_group_rank >= 1 && row.forecast_group_rank <= 6;
    const metadata = [
        row.fg_category ?? "Tanpa Kategori",
        row.fg_size == null ? "Tanpa Ukuran" : formatProductSize(row.fg_size),
        row.fg_unit ?? "Tanpa UOM",
    ].join(" · ");

    return (
        <div className="flex w-52 max-w-52 flex-col items-start gap-1 whitespace-normal [overflow-wrap:anywhere]" title={!showGroup && row.forecast_group ? `Grup Forecast: ${row.forecast_group.name}` : undefined}>
            <span className="text-sm font-bold leading-tight text-foreground">
                {row.fg_name}
            </span>
            <span className="text-[10px] font-medium leading-tight text-muted-foreground">
                {metadata}
            </span>
            {isTopGroup ? <ForecastGroupLabel group={row.forecast_group} rank={row.forecast_group_rank} /> : showGroup && <ForecastGroupLabel group={row.forecast_group} />}
        </div>
    );
}
