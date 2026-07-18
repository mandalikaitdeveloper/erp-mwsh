import type { ColumnDef } from "@tanstack/react-table";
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
};

export const FGStockColumns = ({ sortBy, sortOrder, onSort, onAdjust }: Props): ColumnDef<ResponseFGStockDTO>[] => [
    {
        id: "code",
        accessorKey: "code",
        enableHiding: false,
        header: () => <SortableHeader label="FG CODE" sortKey="code" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => (
            <span className="font-mono font-bold text-sm text-slate-800">{row.original.code}</span>
        ),
    },
    {
        id: "name",
        accessorKey: "name",
        header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />,
        cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.name}</span>,
    },
    {
        id: "locations",
        header: "LOKASI",
        cell: ({ row }) => (
            <div className="flex flex-col gap-0.5">
                {row.original.locations.map((loc) => (
                    <span key={loc.location_code} className="text-[10px] text-slate-500">
                        {loc.location_name}: <span className="font-mono font-bold text-slate-800">{loc.qty}</span>
                        {loc.qty < 0 && (
                            <Badge variant="destructive" className="ml-1 text-[9px] px-1 py-0">oversold</Badge>
                        )}
                    </span>
                ))}
            </div>
        ),
    },
    {
        id: "total",
        header: () => <span className="text-[9px] uppercase font-black tracking-widest text-slate-500">TOTAL</span>,
        cell: ({ row }) => (
            <span className={`font-mono font-bold text-sm ${row.original.total < 0 ? "text-red-600" : "text-slate-800"}`}>
                {row.original.total}
            </span>
        ),
    },
    {
        id: "actions",
        header: "AKSI",
        cell: ({ row }) => (
            <Can perm={PERMISSIONS.inventory.fgWrite}>
                <Button
                    variant="outline" size="sm"
                    className="h-7 text-[10px] py-0 px-2 font-bold text-blue-600 hover:bg-blue-50 border-blue-200"
                    onClick={() => onAdjust({ slug: row.original.slug, name: row.original.name })}
                >
                    Adjust
                </Button>
            </Can>
        ),
    },
];
