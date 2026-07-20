import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGStockSummaryDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

export function FGStockSummaryColumns(): ColumnDef<ResponseFGStockSummaryDTO>[] {
    return [
        {
            accessorKey: "code",
            header: "Code",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-slate-800">{row.original.code}</span>
                    <span className="text-[11px] text-muted-foreground">{row.original.name}</span>
                </div>
            ),
        },
        ...row0MonthColumns(),
    ];
}

function row0MonthColumns(): ColumnDef<ResponseFGStockSummaryDTO>[] {
    const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    return Array.from({ length: 7 }, (_, i) => i).map((i) => ({
        id: `month-${i}`,
        header: () => {
            return "";
        },
        cell: ({ row }) => {
            const m = row.original.months[i];
            if (!m) return null;
            const [y, mo] = m.period_month.split("-").map(Number);
            return (
                <div className="text-right tabular-nums">
                    <div className="text-[9px] uppercase text-muted-foreground">{names[mo! - 1]} {y}</div>
                    <div className="text-sm font-bold text-slate-800">{m.total_qty.toLocaleString()}</div>
                </div>
            );
        },
    }));
}
