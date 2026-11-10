import type { ColumnDef } from "@tanstack/react-table";
import { SortableHeader } from "@/components/ui/table/sortable";
import type { ResponseRMIssuanceRekapDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";

interface Props {
    channelCols: Array<[code: string, name: string]>;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort: (key: string) => void;
}

export const RMRekapColumns = ({ channelCols, sortBy, sortOrder, onSort }: Props): ColumnDef<ResponseRMIssuanceRekapDTO>[] => [
    {
        id: "rm_barcode",
        meta: { label: "BARCODE" },
        header: () => (
            <SortableHeader label="BARCODE" sortKey="rm_barcode" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <span className="font-mono text-[10px] font-bold text-muted-foreground">{row.original.rm_barcode}</span>
        ),
    },
    {
        id: "rm_name",
        meta: { label: "NAMA" },
        header: () => (
            <SortableHeader label="NAMA" sortKey="rm_name" activeSortBy={sortBy} activeSortOrder={sortOrder} onSort={onSort} />
        ),
        cell: ({ row }) => (
            <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{row.original.rm_name}</span>
                {row.original.rm_unit !== null && (
                    <span className="text-[9px] text-muted-foreground">{row.original.rm_unit}</span>
                )}
            </div>
        ),
    },
    ...channelCols.map(([code, name]) => ({
        id: `channel_${code}`,
        meta: { label: name },
        header: () => <span className="text-[9px] font-black uppercase whitespace-nowrap">{name}</span>,
        enableSorting: false,
        cell: ({ row }: { row: { original: ResponseRMIssuanceRekapDTO } }) => {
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
