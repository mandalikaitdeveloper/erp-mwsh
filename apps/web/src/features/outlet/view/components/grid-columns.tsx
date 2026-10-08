import type { ColumnDef } from "@tanstack/react-table";
import type { OutletViewRowDTO, ResponseOutletViewDTO } from "@erp/shared/outlet/view/view.schema";

export const formatQuantity = (value: number): string => value.toLocaleString("id-ID", { maximumSignificantDigits: 21 });
export function createViewColumns(data?: ResponseOutletViewDTO): ColumnDef<OutletViewRowDTO>[] {
    const groups = new Map<string, { name: string | null; columns: ColumnDef<OutletViewRowDTO>[] }>();
    for (const column of data?.columns ?? []) {
        const group = groups.get(column.outlet_code) ?? { name: column.outlet_name, columns: [] };
        group.columns.push({
            id: column.key, enableSorting: false, enablePinning: false,
            header: () => <span className="block min-w-28 text-center text-xs font-normal">{column.date}</span>,
            cell: ({ row }) => <span className="block text-center text-sm font-bold tabular-nums">{row.original.values[column.key] === undefined ? "" : formatQuantity(row.original.values[column.key]!)}</span>,
            footer: () => <span className="block text-center tabular-nums">{formatQuantity(data?.page_column_totals[column.key] ?? 0)}</span>,
        });
        groups.set(column.outlet_code, group);
    }
    return [{
        id: "fg", header: "FG", enableSorting: false, enablePinning: false, enableHiding: false,
        cell: ({ row }) => <div className="min-w-56"><p className="text-sm font-bold">{row.original.product_code}</p><p className="text-xs text-muted-foreground">{row.original.product_name ?? "Nama tidak tersedia"}</p></div>,
        footer: "Total halaman",
    }, ...[...groups].map(([code, group]): ColumnDef<OutletViewRowDTO> => ({
        id: `outlet:${code}`, enableSorting: false, enablePinning: false,
        header: () => <span className="block w-full text-center" title={group.name ?? "Nama tidak tersedia"}>{code}</span>,
        columns: group.columns,
    }))];
}
