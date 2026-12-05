import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockOutletReturnListItemDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";
import { OUTLET_RETURN_STATUS_LABELS } from "../outlet-return.labels";

export const outletReturnColumns: ColumnDef<ResponseItemStockOutletReturnListItemDTO>[] = [
    {
        accessorKey: "document_number", header: "No. Dokumen", enableHiding: false,
        cell: ({ row }) => (
            <Link className="font-semibold text-primary" to="/warehouse/item-stock/fg/outlet-return/$slug" params={{ slug: row.original.slug }}>
                {row.original.document_number}
            </Link>
        ),
    },
    { id: "location", header: "Gudang", cell: ({ row }) => row.original.location.name },
    { id: "outlet", header: "Outlet", cell: ({ row }) => `${row.original.outlet.code} — ${row.original.outlet.name}` },
    {
        accessorKey: "line_count", header: () => <span className="block text-right">Jumlah barang</span>, meta: { label: "Jumlah barang" },
        cell: ({ row }) => <span className="block text-right tabular-nums">{formatNumber(row.original.line_count)}</span>,
    },
    {
        accessorKey: "total_qty", header: () => <span className="block text-right">Total qty</span>, meta: { label: "Total qty" },
        cell: ({ row }) => <span className="block text-right tabular-nums">{formatNumber(row.original.total_qty)}</span>,
    },
    {
        accessorKey: "status", header: "Status",
        cell: ({ row }) => <Badge variant="outline">{OUTLET_RETURN_STATUS_LABELS[row.original.status]}</Badge>,
    },
    { accessorKey: "occurred_on", header: "Tanggal Kejadian" },
];
