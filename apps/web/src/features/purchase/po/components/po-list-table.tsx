import { type ReactNode, useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/table/data";
import type { LoadMoreState } from "@/components/ui/table/load-more-status";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderItemsDialog } from "./po-items-dialog";

type Row = ResponsePurchaseOrderDTO;

// A business date is a UTC calendar day: read it in UTC so it never shifts (BR14, dd/MM/yyyy).
const formatEstimate = (date: Date): string =>
    date.toLocaleDateString("id-ID", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });

function EstimatedCompletion({ date }: { date: Date | null }) {
    if (date === null) return <span className="text-xs text-muted-foreground">LT belum diisi</span>;
    return <span className="text-[9px] font-semibold text-foreground tabular-nums">{formatEstimate(date)}</span>;
}

export function PurchaseOrderListTable({
    rows,
    total,
    page,
    pageSize,
    onPageChange,
    onPageSizeChange,
    loadMore,
    renderToolbar,
    showEstimate = false,
}: {
    rows: Row[];
    total: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    loadMore?: LoadMoreState;
    renderToolbar?: (settings: ReactNode) => ReactNode;
    /** Tab `Terbuka` only (BR14): adds the column `Estimasi Selesai` after `Tanggal PO`. */
    showEstimate?: boolean;
}) {
    const { hasAll } = usePermissions();
    const columns = useMemo<ColumnDef<Row>[]>(() => [
        {
            id: "po_number",
            header: "Nomor",
            cell: ({ row }) => (
                hasAll(purchaseCapabilityPermissions(row.original.category, "read")) ? <Link
                    to="/purchase/po/$slug"
                    params={{ slug: row.original.slug }}
                    className="font-mono text-sm font-bold text-info hover:underline"
                >
                    {formatPoNumberLabel(row.original)}
                </Link> : null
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
        ...(showEstimate ? [{
            id: "estimated_completion_date",
            header: "Estimasi Selesai",
            cell: ({ row }: { row: { original: Row } }) => <EstimatedCompletion date={row.original.estimated_completion_date ?? null} />,
        } satisfies ColumnDef<Row>] : []),
        {
            id: "status",
            header: "Status",
            cell: ({ row }) => (
                <div className="flex flex-col items-start gap-1.5">
                    <PurchaseOrderStatusBadge status={row.original.status} />
                    {row.original.correction_requested && (
                        <Badge
                            variant="outline"
                            aria-label="PO perlu koreksi"
                            className="border-warning bg-warning px-2.5 py-1 text-[11px] font-black text-warning-foreground shadow-sm"
                        >
                            <AlertTriangle aria-hidden />
                            Perlu Koreksi
                        </Badge>
                    )}
                </div>
            ),
        },
        {
            id: "item_count",
            header: "Item",
            cell: ({ row }) => hasAll(purchaseCapabilityPermissions(row.original.category, "read"))
                ? <PurchaseOrderItemsDialog po={row.original} />
                : <span className="block text-right text-sm font-bold tabular-nums text-foreground">{row.original.item_count}</span>,
        },
        {
            id: "ordered_qty",
            header: "Qty Pesan",
            cell: ({ row }) => <span className="block text-right font-mono text-sm font-bold tabular-nums text-foreground">{row.original.ordered_qty}</span>,
        },
        {
            id: "net_received_qty",
            header: "Diterima",
            cell: ({ row }) => <span className="block text-right font-mono text-sm font-bold tabular-nums text-foreground">{row.original.net_received_qty}</span>,
        },
        {
            id: "open_qty",
            header: "Open",
            cell: ({ row }) => <span className="block text-right font-mono text-sm font-bold tabular-nums text-info">{row.original.open_qty}</span>,
        },
        {
            id: "qc",
            header: "Sedang Diperiksa / Belum Dikirim",
            cell: ({ row }) => row.original.qc ? (
                <div className="flex flex-col text-right">
                    <span className="font-mono text-sm font-bold tabular-nums text-foreground">{row.original.qc.in_qc_qty}</span>
                    <span className="font-mono text-[10px] tabular-nums text-info">Sisa {row.original.qc.supplier_open_qty}</span>
                </div>
            ) : <span className="text-xs text-muted-foreground">—</span>,
        },
        {
            id: "total_amount",
            header: "Total",
            cell: ({ row }) => (
                <div className="text-right">
                    <span className="font-mono text-sm font-bold tabular-nums text-foreground">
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
            meta: { label: "Aksi" },
            header: "",
            cell: ({ row }) => (
                hasAll(purchaseCapabilityPermissions(row.original.category, "read")) ? <div className="flex justify-end">
                    <Link to="/purchase/po/$slug" params={{ slug: row.original.slug }}>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[10px] px-2 py-0 font-black uppercase text-foreground hover:bg-muted border-border"
                        >
                            <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                        </Button>
                    </Link>
                </div> : null
            ),
        },
    ], [hasAll, showEstimate]);

    return (
        <DataTable
            tableId="purchase-po-list"
            renderToolbar={renderToolbar}
            showPagination={false}
            columns={columns}
            data={rows}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            loadMore={loadMore}
        />
    );
}
