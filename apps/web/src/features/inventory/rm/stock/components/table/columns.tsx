import type { ColumnDef } from "@tanstack/react-table";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseRMStockDTO, QueryRMStockDTO } from "@erp/shared/inventory/rm/stock/stock.schema";

type Props = {
    sortBy: QueryRMStockDTO["sortBy"];
    sortOrder: QueryRMStockDTO["sortOrder"];
    onSort: (key: string) => void;
    onAdjust: (rm: { slug: string; barcode: string | null }) => void;
    locationKeys: [string, string][];
};

export const RMStockColumns = ({ sortBy, sortOrder, onSort, onAdjust, locationKeys }: Props): ColumnDef<ResponseRMStockDTO>[] => {
    const locColumns: ColumnDef<ResponseRMStockDTO>[] = locationKeys.map(([code, name]) => ({
        id: `loc-${code}`,
        header: name,
        cell: ({ row }) => {
            const loc = row.original.locations.find((l) => l.location_code === code);
            if (!loc) return null;
            return (
                <div className="flex items-center gap-1">
                    <span className={`font-mono font-bold text-sm ${loc.qty < 0 ? "text-destructive" : "text-foreground"}`}>
                        {loc.qty}
                    </span>
                    {loc.qty < 0 && (
                        <Badge variant="destructive" className="text-[9px] px-1 py-0">oversold</Badge>
                    )}
                </div>
            );
        },
    }));

    return [
        {
            id: "name",
            accessorKey: "name",
            enableHiding: false,
            header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="font-bold text-sm text-foreground">{row.original.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">{row.original.barcode ?? "—"}</span>
                </div>
            ),
        },
        ...locColumns,
        {
            id: "good_qty",
            header: () => <span className="text-[9px] uppercase font-black tracking-widest text-success">GOOD</span>,
            cell: ({ row }) => (
                <span className="font-mono font-bold text-sm text-foreground">
                    {row.original.good_qty ?? 0}
                </span>
            ),
        },
        {
            id: "hold_qty",
            header: () => <span className="text-[9px] uppercase font-black tracking-widest text-warning">HOLD</span>,
            cell: ({ row }) => (
                <span className="font-mono font-bold text-sm text-foreground">
                    {row.original.hold_qty ?? 0}
                </span>
            ),
        },
        {
            id: "reject_qty",
            header: () => <span className="text-[9px] uppercase font-black tracking-widest text-destructive">REJECT</span>,
            cell: ({ row }) => (
                <span className="font-mono font-bold text-sm text-foreground">
                    {row.original.reject_qty ?? 0}
                </span>
            ),
        },
        {
            id: "available_qty",
            header: () => <span className="text-[9px] uppercase font-black tracking-widest text-primary">TERSEDIA</span>,
            cell: ({ row }) => (
                <span className="font-mono font-bold text-sm text-foreground">
                    {row.original.available_qty ?? 0}
                </span>
            ),
        },
        {
            id: "total",
            header: () => <span className="text-[9px] uppercase font-black tracking-widest text-muted-foreground">TOTAL</span>,
            cell: ({ row }) => (
                <span className={`font-mono font-bold text-sm ${(row.original.total ?? 0) < 0 ? "text-destructive" : "text-foreground"}`}>
                    {row.original.total ?? row.original.physical_qty ?? 0}
                </span>
            ),
        },
        {
            id: "actions",
            header: "AKSI",
            cell: ({ row }) => (
                <Can perm={PERMISSIONS.inventory.rmStockWrite}>
                    <Button
                        variant="outline" size="sm"
                        className="h-7 text-[10px] py-0 px-2 font-bold text-info hover:bg-info/10 border-info/25"
                        onClick={() => onAdjust({ slug: row.original.slug, barcode: row.original.barcode })}
                    >
                        Adjust
                    </Button>
                </Can>
            ),
        },
    ];
};
