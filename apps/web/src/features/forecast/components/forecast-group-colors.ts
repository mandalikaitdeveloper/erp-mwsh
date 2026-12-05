import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { cn } from "@/lib/utils";

const groupBackgrounds = ["bg-primary/5", "bg-info/10", "bg-secondary/60", "bg-primary/15", "bg-muted/70", "bg-info/20"] as const;

function isTopRank(row: ResponseForecastDTO): boolean {
    return row.forecast_group_rank != null && row.forecast_group_rank >= 1 && row.forecast_group_rank <= 6;
}

export function getForecastGroupColors(rows: ResponseForecastDTO[]): ReadonlyMap<string, string> {
    const colors = new Map<string, string>();
    const groups = new Map<string, string>();
    rows.forEach((row, index) => {
        const boundary = !isTopRank(row) && index > 0 && isTopRank(rows[index - 1]!);
        let background: string | undefined;
        if (isTopRank(row)) {
            background = row.forecast_group_rank! % 2 === 1 ? "bg-highlight/12" : "bg-highlight/24";
        } else if (row.forecast_group) {
            const id = row.forecast_group.id;
            if (!groups.has(id)) groups.set(id, groupBackgrounds[groups.size % groupBackgrounds.length]!);
            background = groups.get(id);
        }
        const color = cn(background, boundary && "border-t-4 border-t-highlight");
        if (color) colors.set(row.fg_slug, color);
    });
    return colors;
}

export function applyForecastRowColors(columns: ColumnDef<ResponseForecastDTO>[], colors?: ReadonlyMap<string, string>): ColumnDef<ResponseForecastDTO>[] {
    return columns.map((column, index) => ({ ...column, meta: { ...column.meta,
        headerClassName: "py-1.5",
        getCellClassName: (row: ResponseForecastDTO) => cn("py-1.5 align-middle", colors?.get(row.fg_slug), index === 0 && isTopRank(row) && "border-l-4 border-l-highlight"),
    } }));
}
