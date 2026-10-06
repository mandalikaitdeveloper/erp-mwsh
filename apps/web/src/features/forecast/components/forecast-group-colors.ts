import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { cn } from "@/lib/utils";

const groupBackgrounds = ["bg-primary/5", "bg-info/10", "bg-secondary/60", "bg-primary/15", "bg-muted/70", "bg-info/20"] as const;

export function getForecastGroupColors(rows: ResponseForecastDTO[]): ReadonlyMap<string, string> {
    const ids = [...new Set(rows.flatMap((row) => row.forecast_group ? [row.forecast_group.id] : []))].sort();
    return new Map(ids.map((id, index) => [id, groupBackgrounds[index % groupBackgrounds.length]!]));
}

export function applyForecastRowColors(columns: ColumnDef<ResponseForecastDTO>[], colors?: ReadonlyMap<string, string>): ColumnDef<ResponseForecastDTO>[] {
    return columns.map((column) => ({ ...column, meta: { ...column.meta,
        headerClassName: "py-1.5",
        getCellClassName: (row: ResponseForecastDTO) => cn("py-1.5 align-middle", row.forecast_group && colors?.get(row.forecast_group.id)),
    } }));
}
