import type { ColumnDef } from "@tanstack/react-table";
import { SortableHeader } from "@/components/ui/table/sortable";
import type { ResponseFGIssuanceRekapDTO } from "@erp/shared/inventory/issuance/fg/issuance.schema";

interface Props {
    channelCols: Array<[code: string, name: string]>;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
}

export const RekapColumns = ({ channelCols, sortBy, sortOrder, onSort }: Props): ColumnDef<ResponseFGIssuanceRekapDTO>[] => [
    {
        id: "fg_code",
        meta: { label: "KODE" },
        header: () => (
            <SortableHeader label="KODE" sortKey="fg_code" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[10px] font-bold text-muted-foreground">{row.original.fg_code}</span>
        ),
    },
    {
        id: "fg_name",
        meta: { label: "PRODUK" },
        header: () => (
            <SortableHeader label="PRODUK" sortKey="fg_name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{row.original.fg_name}</span>
                {row.original.fg_size !== null && (
                    <span className="text-[9px] text-muted-foreground">{row.original.fg_size} ml</span>
                )}
            </div>
        ),
    },
    ...channelCols.map(([code, name]) => ({
        id: `channel_${code}`,
        meta: { label: name },
        header: () => <span className="text-[9px] font-black uppercase whitespace-nowrap">{name}</span>,
        enableSorting: false,
        cell: ({ row }: { row: { original: ResponseFGIssuanceRekapDTO } }) => {
            const qty = row.original.channels.find((c) => c.channel_code === code)?.qty ?? 0;
            return <span className="font-mono text-xs">{qty}</span>;
        },
    })),
    {
        id: "total_qty",
        meta: { label: "TOTAL" },
        header: () => (
            <SortableHeader label="TOTAL" sortKey="total_qty" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <span className="font-mono font-bold text-sm text-foreground">{row.original.total_qty}</span>
        ),
    },
];
