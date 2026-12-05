import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { cn } from "@/lib/utils";

const groupBackgrounds = ["bg-primary/5", "bg-info/10", "bg-secondary/60", "bg-primary/15", "bg-muted/70", "bg-info/20"] as const;

function isTopRank(row: ResponseForecastDTO): boolean {
    return row.forecast_group_rank != null && row.forecast_group_rank >= 1 && row.forecast_group_rank <= 6;
}

type GroupTone = "top-light" | "top-strong" | `cycle-${0 | 1 | 2 | 3 | 4 | 5}` | null;

export function forecastGroupTones(rows: ReadonlyArray<{ groupId: string | null; rank: number | null }>): Array<{ tone: GroupTone; boundary: boolean; topEdge: boolean }> {
    const groups = new Map<string, GroupTone>();
    const top = (rank: number | null) => rank != null && rank >= 1 && rank <= 6;
    return rows.map((row, index) => {
        const topEdge = top(row.rank);
        let tone: GroupTone = null;
        if (topEdge) tone = row.rank! % 2 === 1 ? "top-light" : "top-strong";
        else if (row.groupId) {
            if (!groups.has(row.groupId)) groups.set(row.groupId, `cycle-${groups.size % 6}` as GroupTone);
            tone = groups.get(row.groupId)!;
        }
        return { tone, boundary: !topEdge && index > 0 && top(rows[index - 1]!.rank), topEdge };
    });
}

export function getForecastGroupColors(rows: ResponseForecastDTO[]): ReadonlyMap<string, string> {
    const colors = new Map<string, string>();
    const tones = forecastGroupTones(rows.map(row => ({ groupId: row.forecast_group?.id ?? null, rank: row.forecast_group_rank ?? null })));
    rows.forEach((row, index) => {
        const { tone, boundary } = tones[index]!;
        const background = tone === "top-light" ? "bg-highlight/12" : tone === "top-strong" ? "bg-highlight/20" : tone ? groupBackgrounds[Number(tone.slice(-1))] : undefined;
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
