import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseRMStockSummaryDTO } from "@erp/shared/inventory/rm/stock/stock.schema";
import { formatQuantity } from "@/lib/utils";

function monthsAgoFromPeriod(periodMonth: string, now: Date): number {
    const [y, m] = periodMonth.split("-").map(Number);
    if (!y || m === undefined) return 6;
    return (now.getFullYear() - y) * 12 + (now.getMonth() - (m - 1));
}

export function RMStockSummaryColumns(periodMonth?: string, periodMonthTo?: string): ColumnDef<ResponseRMStockSummaryDTO>[] {
    return [
        {
            accessorKey: "barcode",
            header: "Code",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-foreground">{row.original.barcode ?? "—"}</span>
                    <span className="text-[11px] text-muted-foreground">{row.original.name}</span>
                </div>
            ),
        },
        ...row0MonthColumns(periodMonth, periodMonthTo),
    ];
}

function row0MonthColumns(periodMonth?: string, periodMonthTo?: string): ColumnDef<ResponseRMStockSummaryDTO>[] {
    const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const now = new Date();
    const startIdx = periodMonth
        ? Math.max(0, 6 - monthsAgoFromPeriod(periodMonth, now))
        : 0;
    const endIdx = periodMonthTo
        ? Math.min(6, 6 - monthsAgoFromPeriod(periodMonthTo, now))
        : 6;
    const count = Math.max(0, endIdx - startIdx + 1);
    const months = Array.from({ length: count }, (_, i) => {
        const idx = startIdx + i;
        const d = new Date(now.getFullYear(), now.getMonth() - (6 - idx), 1);
        return { label: `${MONTH_NAMES[d.getMonth()]!} ${d.getFullYear()}`, idx };
    });
    return months.map((m) => ({
        id: `month-${m.idx}`,
        header: m.label,
        cell: ({ row }) => {
            const mon = row.original.months[m.idx];
            if (!mon) return null;
            return (
                <div className="tabular-nums flex flex-col gap-0.5">
                    <div className="flex items-center gap-1">
                        <span className="text-[10px] text-muted-foreground uppercase font-medium">Fisik</span>
                        <span className="text-sm font-bold text-foreground">{formatQuantity(mon.total_qty)}</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground font-medium">
                        Avail: {formatQuantity((mon.available_qty ?? mon.good_qty) ?? 0)}
                    </div>
                    <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
                        <span className="text-success font-medium">G: {formatQuantity(mon.good_qty ?? 0)}</span>
                        <span className="text-warning font-medium">H: {formatQuantity(mon.hold_qty ?? 0)}</span>
                        <span className="text-destructive font-medium">R: {formatQuantity(mon.reject_qty ?? 0)}</span>
                    </div>
                </div>
            );
        },
    }));
}
