import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockDisposalListItemDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { Badge } from "@/components/ui/badge";
import { formatNumber, formatQuantity } from "@/lib/utils";
import { DISPOSAL_PATHS, DISPOSAL_STATUS_LABELS } from "../disposal.labels";
import type { ItemStockType } from "../disposal.service";

// One column set per item type: the document link goes to the type's route, and RM totals show decimals (AC61).
const buildColumns = (type: ItemStockType): ColumnDef<ResponseItemStockDisposalListItemDTO>[] => [
    {
        accessorKey: "document_number", header: "No. Dokumen", enableHiding: false,
        cell: ({ row }) => (
            <Link className="font-semibold text-primary" to={DISPOSAL_PATHS[type].document} params={{ slug: row.original.slug }}>
                {row.original.document_number}
            </Link>
        ),
    },
    { id: "location", header: "Gudang", cell: ({ row }) => row.original.location.name },
    {
        accessorKey: "line_count", header: () => <span className="block text-right">Jumlah barang</span>, meta: { label: "Jumlah barang" },
        cell: ({ row }) => <span className="block text-right tabular-nums">{formatNumber(row.original.line_count)}</span>,
    },
    {
        accessorKey: "total_qty", header: () => <span className="block text-right">Total qty</span>, meta: { label: "Total qty" },
        cell: ({ row }) => <span className="block text-right tabular-nums">{(type === "rm" ? formatQuantity : formatNumber)(row.original.total_qty)}</span>,
    },
    {
        accessorKey: "status", header: "Status",
        cell: ({ row }) => <Badge variant="outline">{DISPOSAL_STATUS_LABELS[row.original.status]}</Badge>,
    },
    { accessorKey: "occurred_on", header: "Tanggal Kejadian" },
    { accessorKey: "created_by", header: "Dibuat Oleh" },
];

export const disposalColumns: Record<ItemStockType, ColumnDef<ResponseItemStockDisposalListItemDTO>[]> = { fg: buildColumns("fg"), rm: buildColumns("rm") };
