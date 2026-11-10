import type { ColumnDef } from "@tanstack/react-table";
import type { OutletViewRowDTO, ResponseOutletViewDTO } from "@erp/shared/outlet/view/view.schema";

export const formatQuantity = (value: number): string =>
    value.toLocaleString("id-ID", { maximumSignificantDigits: 21 });

export function createViewColumns(data?: ResponseOutletViewDTO): ColumnDef<OutletViewRowDTO>[] {
    const groups = new Map<string, { name: string | null; columns: ColumnDef<OutletViewRowDTO>[] }>();

    for (const column of data?.columns ?? []) {
        const group = groups.get(column.outlet_code) ?? { name: column.outlet_name, columns: [] };
        group.columns.push({
            id: column.key,
            enableSorting: false,
            enablePinning: false,
            meta: { label: `${column.outlet_code} · ${column.date}` },
            header: () => (
                <span className="block min-w-28 text-center font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                    {column.date}
                </span>
            ),
            cell: ({ row }) => (
                <span className="block text-center font-mono text-sm font-bold tabular-nums text-foreground">
                    {row.original.values[column.key] === undefined
                        ? ""
                        : formatQuantity(row.original.values[column.key]!)}
                </span>
            ),
            footer: () => (
                <span className="block text-center font-mono text-xs font-bold tabular-nums text-foreground">
                    {formatQuantity(data?.page_column_totals[column.key] ?? 0)}
                </span>
            ),
        });
        groups.set(column.outlet_code, group);
    }

    return [
        {
            id: "fg",
            meta: { label: "PRODUK (FG)" },
            header: () => (
                <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                    PRODUK (FG)
                </span>
            ),
            enableSorting: false,
            enablePinning: false,
            enableHiding: false,
            cell: ({ row }) => (
                <div className="min-w-56 space-y-0.5">
                    <p className="font-mono text-sm font-bold text-foreground">
                        {row.original.product_code}
                    </p>
                    <p
                        className="line-clamp-1 text-xs text-muted-foreground"
                        title={row.original.product_name ?? undefined}
                    >
                        {row.original.product_name ?? "Nama tidak tersedia"}
                    </p>
                </div>
            ),
            footer: () => (
                <span className="text-[10px] font-black uppercase tracking-wider text-foreground">
                    Total halaman
                </span>
            ),
        },
        ...[...groups].map(([code, group]): ColumnDef<OutletViewRowDTO> => ({
            id: `outlet:${code}`,
            enableSorting: false,
            enablePinning: false,
            header: () => (
                <div
                    className="flex flex-col items-center justify-center py-0.5"
                    title={group.name ?? "Nama tidak tersedia"}
                >
                    <span className="font-mono text-xs font-bold text-foreground">{code}</span>
                    {group.name && (
                        <span className="max-w-40 truncate text-[10px] font-normal text-muted-foreground">
                            {group.name}
                        </span>
                    )}
                </div>
            ),
            columns: group.columns,
        })),
    ];
}

