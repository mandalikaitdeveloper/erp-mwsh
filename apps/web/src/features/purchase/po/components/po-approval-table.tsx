import { useMemo } from "react";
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
import { PURCHASE_ORDER_APPROVAL_KIND_LABELS } from "../po.labels";

type Row = ResponsePurchaseOrderDTO;

const isRevisionRow = (row: Row): boolean => (row.approval_kind ?? "NEW_PO") !== "NEW_PO";

/** A revision row opens the detail at its revision banner (ui.md → Approval inbox); a new PO opens the detail only. */
const detailHash = (row: Row): string | undefined => (isRevisionRow(row) ? "revisi" : undefined);

/** Who asked and when: the waiting revision for a revision row (BR21), else the submission of a new PO. */
function requesterOf(row: Row): { name: string; at: Date | null } {
    if (isRevisionRow(row) && row.pending_revision) {
        return { name: row.pending_revision.requested_by_name ?? row.pending_revision.requested_by, at: new Date(row.pending_revision.requested_at) };
    }
    return {
        name: row.pending_submission?.submitted_by ?? row.created_by,
        at: row.pending_submission ? new Date(row.pending_submission.submitted_at) : null,
    };
}

export function PurchaseOrderApprovalTable({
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
                        hash={detailHash(row.original)}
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
            id: "approval_kind",
            meta: { label: "Jenis" },
            header: "Jenis",
            cell: ({ row }) => <span className="text-sm">{PURCHASE_ORDER_APPROVAL_KIND_LABELS[row.original.approval_kind ?? "NEW_PO"]}</span>,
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
            cell: ({ row }) => {
                const requester = requesterOf(row.original);
                return (
                    <div className="flex flex-col">
                        <span className="text-sm">{requester.name}</span>
                        {requester.at && <span className="text-[10px] text-muted-foreground">{requester.at.toLocaleString("id-ID")}</span>}
                    </div>
                );
            },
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
                        <Link to="/purchase/po/$slug" params={{ slug: row.original.slug }} hash={detailHash(row.original)}>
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

    if (isError) return <TableLoadError object="persetujuan PO" onRetry={onRetry} />;
    if (isLoading && data.length === 0) return <TableSkeleton />;

    return (
        <DataTable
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
