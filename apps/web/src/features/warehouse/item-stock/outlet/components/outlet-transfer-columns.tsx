import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { StatusPill } from "@/components/ui/status-pill";
import { formatWib } from "@/lib/utils";
import { transferStatusClasses, transferStatusLabels } from "@/features/warehouse/transfer/transfer.labels";
import { OUTLET_DIRECTION_LABELS, transferDirection, transferSides } from "../outlet-transfer-view";

type Row = ResponseStockTransferDTO;

/**
 * The tab Transfer: No. Dokumen, Arah, Gudang, Outlet, Status, Tanggal (ui.md S7f, Tab Transfer). The document number leads and
 * links to the outlet transfer page (DS-G02). The row opens that page; the Gudang records its steps on its own page.
 */
export function getOutletTransferColumns(): ColumnDef<Row>[] {
    return [
        {
            id: "document_number",
            meta: { label: "No. Dokumen" },
            enableHiding: false,
            header: "No. Dokumen",
            cell: ({ row }) => (
                <Link to="/outlet/item-stock/transfer/$slug" params={{ slug: row.original.slug }} className="font-mono text-xs font-bold text-primary hover:underline">
                    {row.original.document_number}
                </Link>
            ),
        },
        {
            id: "direction",
            meta: { label: "Arah" },
            header: "Arah",
            cell: ({ row }) => {
                const direction = transferDirection(row.original);
                return direction ? OUTLET_DIRECTION_LABELS[direction] : "—";
            },
        },
        { id: "warehouse", meta: { label: "Gudang" }, header: "Gudang", cell: ({ row }) => transferSides(row.original).warehouse?.name ?? "—" },
        { id: "outlet", meta: { label: "Outlet" }, header: "Outlet", cell: ({ row }) => transferSides(row.original).outlet?.name ?? "—" },
        {
            id: "status",
            meta: { label: "Status" },
            header: "Status",
            cell: ({ row }) => <StatusPill className={transferStatusClasses[row.original.status]}>{transferStatusLabels[row.original.status]}</StatusPill>,
        },
        { id: "created_at", meta: { label: "Tanggal" }, header: "Tanggal", cell: ({ row }) => formatWib(row.original.created_at) },
    ];
}
