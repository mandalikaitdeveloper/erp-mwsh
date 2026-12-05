import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseItemStockConditionListItemDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/utils";
import { CONDITION_STATUS_LABELS } from "../condition.labels";
import { conditionMoveText } from "../condition-view";

export const conditionHistoryColumns: ColumnDef<ResponseItemStockConditionListItemDTO>[] = [
    {
        accessorKey: "document_number", header: "No. Dokumen", enableHiding: false,
        cell: ({ row }) => (
            <Link className="font-semibold text-primary" to="/warehouse/item-stock/fg/condition/$slug" params={{ slug: row.original.slug }}>
                {row.original.document_number}
            </Link>
        ),
    },
    { id: "item", header: "Item", cell: ({ row }) => `${row.original.item.sku} — ${row.original.item.name}` },
    { id: "location", header: "Lokasi", cell: ({ row }) => row.original.location.name },
    { id: "move", header: "Perpindahan", cell: ({ row }) => conditionMoveText(row.original) },
    {
        accessorKey: "qty", header: () => <span className="block text-right">Jumlah</span>, meta: { label: "Jumlah" },
        cell: ({ row }) => <span className="block text-right tabular-nums">{formatNumber(row.original.qty)}</span>,
    },
    {
        accessorKey: "status", header: "Status",
        cell: ({ row }) => <Badge variant="outline">{CONDITION_STATUS_LABELS[row.original.status]}</Badge>,
    },
    { accessorKey: "occurred_on", header: "Tanggal Kejadian" },
];
