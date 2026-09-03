import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { DataTable } from "@/components/ui/table/data";
import type { ResponsePurchaseOrderOpenLineDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

type Row = ResponsePurchaseOrderOpenLineDTO;

const quantityText = (row: Row): string =>
    `${row.ordered_qty} / ${row.net_received_qty} / ${row.open_qty}${row.uom ? ` ${row.uom}` : ""}`;

export function PurchaseOrderOpenLinesTable({
    rows,
    total,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
}: {
    rows: Row[];
    total: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
}) {
    const columns = useMemo<ColumnDef<Row>[]>(() => [
        {
            id: "po_number",
            header: "Kode PO",
            cell: ({ row }) => (
                <Link
                    to="/purchase/po/$slug"
                    params={{ slug: row.original.po_slug }}
                    className="font-mono text-sm font-bold text-info hover:underline"
                >
                    {row.original.po_number}
                </Link>
            ),
        },
        {
            id: "rm",
            header: "RM",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-foreground">{row.original.rm.name}</span>
                    <span className="text-[9px] text-muted-foreground">{row.original.rm.code ?? "-"}</span>
                </div>
            ),
        },
        {
            id: "supplier",
            header: "Supplier",
            cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.supplier.name}</span>,
        },
        {
            id: "status",
            header: "Status",
            cell: ({ row }) => <PurchaseOrderStatusBadge status={row.original.status} />,
        },
        {
            id: "po_date",
            header: "Tanggal PO",
            cell: ({ row }) => (
                <span className="text-[9px] font-semibold text-muted-foreground">
                    {row.original.po_date.toLocaleDateString("id-ID")}
                </span>
            ),
        },
        {
            id: "quantity",
            header: "Order / Terima / Open",
            cell: ({ row }) => <span className="font-mono text-sm font-bold text-info">{quantityText(row.original)}</span>,
        },
    ], []);

    return (
        <DataTable
            columns={columns}
            data={rows}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            persistState={false}
        />
    );
}
