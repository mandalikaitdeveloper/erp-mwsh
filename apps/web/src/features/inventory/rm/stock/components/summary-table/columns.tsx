import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseRMStockSummaryDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

export function RMStockSummaryColumns(): ColumnDef<ResponseRMStockSummaryDTO>[] {
    return [
        {
            accessorKey: "barcode",
            header: "Code",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-slate-800">{row.original.barcode ?? "—"}</span>
                    <span className="text-[11px] text-muted-foreground">{row.original.name}</span>
                </div>
            ),
        },
        ...row0MonthColumns(),
    ];
}

function row0MonthColumns(): ColumnDef<ResponseRMStockSummaryDTO>[] {
    const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const now = new Date();
    const months = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (6 - i), 1);
        return { label: `${MONTH_NAMES[d.getMonth()]!} ${d.getFullYear()}`, idx: i };
    });
    return months.map((m) => ({
        id: `month-${m.idx}`,
        header: m.label,
        cell: ({ row }) => {
            const mon = row.original.months[m.idx];
            if (!mon) return null;
            return (
                <div className="text-right tabular-nums">
                    <div className="text-sm font-bold text-slate-800">{mon.total_qty.toLocaleString()}</div>
                </div>
            );
        },
    }));
}
