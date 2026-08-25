import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { CURRENCY_SYMBOL, formatCurrencyAmount, formatIdr } from "@/lib/utils";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type Row = ResponsePurchaseOrderDTO;

export function PurchaseOrderListTable({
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
            header: "Nomor",
            cell: ({ row }) => (
                <Link
                    to="/purchase/po/$slug"
                    params={{ slug: row.original.slug }}
                    className="font-mono text-sm font-bold text-info hover:underline"
                >
                    {row.original.po_number ?? "Draft"}
                </Link>
            ),
        },
        {
            id: "supplier",
            header: "Supplier",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-bold text-foreground">{row.original.supplier.name}</span>
                    {row.original.supplier.code && (
                        <span className="text-[9px] text-muted-foreground">{row.original.supplier.code}</span>
                    )}
                </div>
            ),
        },
        {
            id: "po_date",
            header: "Tanggal PO",
            cell: ({ row }) => (
                <span className="text-[9px] text-muted-foreground font-semibold">
                    {new Date(row.original.po_date).toLocaleDateString("id-ID")}
                </span>
            ),
        },
        {
            id: "status",
            header: "Status",
            cell: ({ row }) => <PurchaseOrderStatusBadge status={row.original.status} />,
        },
        {
            id: "item_count",
            header: "Item",
            cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.item_count}</span>,
        },
        {
            id: "ordered_qty",
            header: "Order",
            cell: ({ row }) => <span className="font-mono text-sm font-bold text-foreground">{row.original.ordered_qty}</span>,
        },
        {
            id: "net_received_qty",
            header: "Terima",
            cell: ({ row }) => <span className="font-mono text-sm font-bold text-foreground">{row.original.net_received_qty}</span>,
        },
        {
            id: "open_qty",
            header: "Open",
            cell: ({ row }) => <span className="font-mono text-sm font-bold text-info">{row.original.open_qty}</span>,
        },
        {
            id: "currency",
            header: "Currency",
            cell: ({ row }) => (
                <span className="font-mono text-sm font-bold text-foreground">
                    {CURRENCY_SYMBOL[row.original.currency]}
                </span>
            ),
        },
        {
            id: "total_amount",
            header: "Total",
            cell: ({ row }) => (
                <div>
                    <span className="font-mono text-sm font-bold text-foreground">
                        {formatCurrencyAmount(row.original.total_amount, row.original.currency)}
                    </span>
                    {row.original.currency !== "IDR" && (
                        <span className="block text-[10px] text-muted-foreground">
                            {formatIdr(row.original.total_amount_idr)}
                        </span>
                    )}
                </div>
            ),
        },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => (
                <div className="flex justify-end">
                    <Link to="/purchase/po/$slug" params={{ slug: row.original.slug }}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[10px] px-2 py-0 font-black uppercase text-foreground hover:bg-muted border-border"
                        >
                            <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                        </Button>
                    </Link>
                </div>
            ),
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