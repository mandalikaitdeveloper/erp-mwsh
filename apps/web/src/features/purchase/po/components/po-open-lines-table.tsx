import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { cn } from "@/lib/utils";
import type { ResponsePurchaseOrderOpenLineDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { formatOpenLineEta, isOpenLineEtaOverdue } from "./po-open-lines-eta";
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
            id: "estimated_arrival",
            header: "Estimasi Tiba",
            cell: ({ row }) => {
                const eta = row.original.estimated_arrival_date;
                if (eta === null) {
                    return <span className="text-[9px] font-semibold text-muted-foreground">—</span>;
                }
                return (
                    <div className="flex flex-col">
                        <span className="text-[9px] font-semibold text-muted-foreground">
                            {eta.toLocaleDateString("id-ID")}
                        </span>
                        <span className={cn("text-[9px] font-bold", isOpenLineEtaOverdue(eta) ? "text-destructive" : "text-info")}>
                            {formatOpenLineEta(eta)}
                        </span>
                    </div>
                );
            },
        },
        {
            id: "quantity",
            header: "Order / Terima / Open",
            cell: ({ row }) => <span className="font-mono text-sm font-bold text-info">{quantityText(row.original)}</span>,
        },
        {
            id: "actions",
            header: "",
            cell: ({ row }) => (
                <div className="flex justify-end">
                    <Link to="/purchase/po/$slug" params={{ slug: row.original.po_slug }}>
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
