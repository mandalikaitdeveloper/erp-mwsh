import type { ColumnDef } from "@tanstack/react-table";
import { stockConditionColumnGroup } from "@/features/inventory/stock-condition/condition-columns";
import { StockTotalCell } from "@/features/inventory/stock-condition/stock-total-cell";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseFGStockDTO, QueryFGStockDTO } from "@erp/shared/inventory/fg/stock/stock.schema";

type Props = {
    sortBy: QueryFGStockDTO["sortBy"];
    sortOrder: QueryFGStockDTO["sortOrder"];
    onSort: (key: string) => void;
    onAdjust: (fg: { slug: string; name: string }) => void;
    onReject?: (fg: { slug: string; name: string }) => void;
    locationKeys: [string, string][];
};

export const FGStockColumns = ({ sortBy, sortOrder, onSort, onAdjust, onReject, locationKeys }: Props): ColumnDef<ResponseFGStockDTO>[] => {
    const locColumns: ColumnDef<ResponseFGStockDTO>[] = locationKeys.map(([code, name]) => ({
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
            meta: { label: "NAMA" },
            header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="font-bold text-sm text-foreground">{row.original.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">{row.original.sku}</span>
                </div>
            ),
        },
        ...locColumns,
        stockConditionColumnGroup<ResponseFGStockDTO>({
            good: (row) => row.good_qty,
            hold: (row) => row.hold_qty,
            reject: (row) => row.reject_qty,
        }),
        {
            id: "total",
            meta: { label: "TOTAL" },
            header: () => <span className="text-[9px] uppercase font-black tracking-widest text-muted-foreground">TOTAL</span>,
            cell: ({ row }) => (
                <StockTotalCell total={row.original.total ?? row.original.physical_qty ?? 0} lastBalance={row.original.last_balance} />
            ),
        },
        {
            id: "actions",
            header: "AKSI",
            cell: ({ row }) => (
                <div className="flex items-center gap-1.5">
                    <Can perm={PERMISSIONS.inventory.fgStockWrite}>
                        <Button
                            variant="outline" size="sm"
                            className="h-7 text-[10px] py-0 px-2 font-bold text-info hover:bg-info/10 border-info/25"
                            onClick={() => onAdjust({ slug: row.original.slug, name: row.original.name })}
                        >
                            Adjust
                        </Button>
                    </Can>
                    {onReject && (
                        <Can perm={PERMISSIONS.inventory.fgStockReject}>
                            <Button
                                variant="outline" size="sm"
                                className="h-7 text-[10px] py-0 px-2 font-bold text-destructive hover:bg-destructive/10 border-destructive/25"
                                onClick={() => onReject({ slug: row.original.slug, name: row.original.name })}
                            >
                                Reject
                            </Button>
                        </Can>
                    )}
                </div>
            ),
        },
    ];
};
