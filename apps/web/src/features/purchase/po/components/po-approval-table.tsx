import { type ReactNode, useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "../po-permissions";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import { formatPoNumberLabel } from "../po-number-label";

type Row = ResponsePurchaseOrderDTO;

export function PurchaseOrderApprovalTable({
    filtered,
    renderToolbar,
    data,
    total,
    page,
    pageSize,
    isLoading,
    isError,
    onRetry,
    onPageChange,
    onPageSizeChange,
}: {
    filtered?: boolean;
    renderToolbar?: (settings: ReactNode) => ReactNode;
    data: Row[];
    total: number;
    page: number;
    pageSize: number;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
}) {
    const { has } = usePermissions();
    const columns = useMemo<ColumnDef<Row>[]>(() => [
        {
            id: "po_number",
            header: "Nomor / Draf",
            cell: ({ row }) => (
                <div className="flex flex-col items-start gap-1">
                    {has(poPermission(row.original.category, "read")) ? <Link
                        to="/purchase/po/$slug"
                        params={{ slug: row.original.slug }}
                        className="font-mono text-sm font-bold text-info hover:underline"
                    >
                        {formatPoNumberLabel(row.original)}
                    </Link> : <span className="font-mono text-sm font-bold">{formatPoNumberLabel(row.original)}</span>}
                    {/* BR21: the approver sees at once that the supplier changed; the detail shows the change (AC31). */}
                    {row.original.supplier_changed === true && <Badge variant="outline" className="border-warning/25 bg-warning/10 text-warning">Supplier diubah</Badge>}
                </div>
            ),
        },
        {
            id: "date",
            header: "Tanggal",
            cell: ({ row }) => <span className="text-sm">{new Date(row.original.po_date).toLocaleDateString("id-ID")}</span>,
        },
        {
            id: "supplier",
            header: "Supplier",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm font-semibold">{row.original.supplier.name}</span>
                    <span className="text-xs text-muted-foreground">{row.original.category}</span>
                </div>
            ),
        },
        {
            id: "requester",
            header: "Diajukan Oleh",
            cell: ({ row }) => (
                <div className="flex flex-col">
                    <span className="text-sm">{row.original.pending_submission?.submitted_by ?? row.original.created_by}</span>
                    {row.original.pending_submission && <span className="text-[10px] text-muted-foreground">{new Date(row.original.pending_submission.submitted_at).toLocaleString("id-ID")}</span>}
                </div>
            ),
        },
        {
            id: "total_amount",
            meta: { label: "Total" },
            header: () => <div className="text-right">Total</div>,
            cell: ({ row }) => (
                <div className="text-right font-mono text-sm">
                    {row.original.currency === "IDR" 
                        ? formatIdr(row.original.total_amount) 
                        : `${row.original.currency} ${formatCurrencyAmount(row.original.total_amount, row.original.currency)}`}
                </div>
            ),
        },
        {
            id: "actions",
            meta: { label: "Aksi" },
            header: "",
            cell: ({ row }) => (
                <div className="flex justify-end">
                    {has(poPermission(row.original.category, "read")) && (
                        <Link to="/purchase/po/$slug" params={{ slug: row.original.slug }}>
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-[10px] px-2 py-0 font-black uppercase text-foreground hover:bg-muted border-border"
                            >
                                <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                            </Button>
                        </Link>
                    )}
                </div>
            ),
        },
    ], [has]);

    let listState: ReactNode;
    if (isError) {
        listState = <TableLoadError object="persetujuan PO" onRetry={onRetry} />;
    } else if (isLoading && data.length === 0) {
        listState = <TableSkeleton />;
    } else if (data.length === 0) {
        listState = (
            <p role="status" className="rounded border bg-card p-8 text-center text-sm text-muted-foreground">
                {filtered ? "Tidak ada PO yang cocok dengan pencarian atau filter ini." : "Tidak ada PO yang menunggu keputusan Anda."}
            </p>
        );
    }

    return (
        <DataTable
            renderToolbar={renderToolbar}
            alternateBody={listState}
            showPagination={!isError && total > 0}
            pageSizeLabel="Baris per halaman"
            fitContent
            tableId="purchase-po-approval"
            columns={columns}
            data={data}
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
        />
    );
}
