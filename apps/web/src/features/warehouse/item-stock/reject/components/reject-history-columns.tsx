import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockRejectListItemDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { Badge } from "@/components/ui/badge";
import { REJECT_STATUS_LABELS } from "../reject.labels";
import { formatNumber } from "@/lib/utils";

export const rejectHistoryColumns: ColumnDef<ResponseItemStockRejectListItemDTO>[] = [
    {
        accessorKey: "document_number", header: "No. Dokumen", enableHiding: false,
        cell: ({ row }) => (
            <Link className="font-semibold text-primary" to="/warehouse/item-stock/fg/reject/$slug" params={{ slug: row.original.slug }}>
                {row.original.document_number}
            </Link>
        ),
    },
    { id: "item", header: "Item", cell: ({ row }) => `${row.original.item.sku} — ${row.original.item.name}` },
    { id: "location", header: "Lokasi", cell: ({ row }) => row.original.location.name },
    {
        accessorKey: "qty", header: () => <span className="block text-right">Jumlah</span>, meta: { label: "Jumlah" },
        cell: ({ row }) => <span className="block text-right tabular-nums">{formatNumber(row.original.qty)}</span>,
    },
    {
        accessorKey: "status", header: "Status",
        cell: ({ row }) => <Badge variant="outline">{REJECT_STATUS_LABELS[row.original.status]}</Badge>,
    },
    { accessorKey: "occurred_on", header: "Tanggal Kejadian" },
];
