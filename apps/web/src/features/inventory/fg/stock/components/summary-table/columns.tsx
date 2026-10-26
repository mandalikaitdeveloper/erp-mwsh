import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";
import { formatNumber } from "@/lib/utils";
import { formatPeriodMonthLabel } from "@/shared/period-month-options";

export function FGStockSummaryColumns(
    months?: { period_month: string }[] | string[],
): ColumnDef<ResponseFGStockSummaryDTO>[] {
    const monthKeys = (months ?? []).map((m) => (typeof m === "string" ? m : m.period_month));

    return [
        {
            accessorKey: "code",
            header: "Code",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-foreground">{row.original.code}</span>
                    <span className="text-[11px] text-muted-foreground">{row.original.name}</span>
                </div>
            ),
        },
        ...monthKeys.map((periodMonth, idx) => ({
            id: `month-${periodMonth}`,
            header: formatPeriodMonthLabel(periodMonth),
            cell: ({ row }: { row: { original: ResponseFGStockSummaryDTO } }) => {
                const mon =
                    row.original.months.find((m) => m.period_month === periodMonth) ??
                    row.original.months[idx];
                if (!mon) return null;
                return (
                    <div className="tabular-nums flex flex-col gap-0.5">
                        <div className="flex items-center gap-1">
                            <span className="text-[10px] text-muted-foreground uppercase font-medium">Fisik</span>
                            <span className="text-sm font-bold text-foreground">{formatNumber(mon.total_qty)}</span>
                        </div>
                        <div className="text-[10px] text-muted-foreground font-medium">
                            Avail: {formatNumber((mon.available_qty ?? mon.good_qty) ?? 0)}
                        </div>
                        <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
                            <span className="text-success font-medium">G: {formatNumber(mon.good_qty ?? 0)}</span>
                            <span className="text-destructive font-medium">R: {formatNumber(mon.reject_qty ?? 0)}</span>
                        </div>
                    </div>
                );
            },
        })),
    ];
}
