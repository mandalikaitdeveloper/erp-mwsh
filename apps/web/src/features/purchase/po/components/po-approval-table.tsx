import { type ReactNode, useMemo, useSyncExternalStore } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/table/data";
import { formatCalendarDate, formatCurrencyAmount, formatIdr } from "@/lib/utils";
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

const FIXED_COLUMNS = { left: ["po_number"], right: ["actions"] };

function subscribeToViewport(notify: () => void) {
    window.addEventListener("resize", notify);
    return () => window.removeEventListener("resize", notify);
}

function approvalTotal(po: Row) {
    return po.currency === "IDR"
        ? formatIdr(po.total_amount)
        : `${po.currency} ${formatCurrencyAmount(po.total_amount, po.currency)}`;
}

function SupplierChange({ po }: { po: Row }) {
    if (!po.supplier_changed) return null;
    return <Badge variant="outline" className="border-warning/25 bg-warning/10 text-warning">Supplier diubah</Badge>;
}

function DetailLink({ po, withNumber = false }: { po: Row; withNumber?: boolean }) {
    const label = formatPoNumberLabel(po);
    return (
        <Link
            to="/purchase/po/$slug"
            params={{ slug: po.slug }}
            hash={detailHash(po)}
            aria-label={`Lihat detail ${label}`}
            className="flex min-h-9 min-w-9 items-center justify-between gap-2 rounded font-bold text-info hover:underline focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-11"
        >
            {withNumber && label}
            <ChevronRight aria-hidden="true" className="ml-auto size-5 shrink-0 lg:mx-auto lg:size-4" />
        </Link>
    );
}

function ApprovalCard({ po, canRead }: { po: Row; canRead: boolean }) {
    const requester = requesterOf(po);
    return (
        <article className="rounded-md border bg-card px-4 pb-4 pt-2 text-sm [overflow-wrap:anywhere]">
            {canRead ? <DetailLink po={po} withNumber /> : <h3 className="py-3 font-bold">{formatPoNumberLabel(po)}</h3>}
            <SupplierChange po={po} />
            <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="font-bold">{po.supplier.name}</p>
                    <p className="text-xs text-muted-foreground">{po.category}</p>
                </div>
                <p className="shrink-0 text-lg font-bold tabular-nums">{approvalTotal(po)}</p>
            </div>
            <dl className="mt-3 grid gap-y-1 border-t pt-3 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-6 sm:gap-y-2 [&_dt]:font-semibold [&_dt]:text-muted-foreground max-sm:[&_dt:not(:first-child)]:mt-1">
                <dt>Jenis</dt>
                <dd>{PURCHASE_ORDER_APPROVAL_KIND_LABELS[po.approval_kind ?? "NEW_PO"]}</dd>
                <dt>Tanggal PO</dt>
                <dd>{formatCalendarDate(po.po_date)}</dd>
                <dt>Diajukan oleh</dt>
                <dd>{requester.name}</dd>
                {requester.at && <>
                    <dt>Waktu pengajuan</dt>
                    <dd>{requester.at.toLocaleString("id-ID")}</dd>
                </>}
            </dl>
        </article>
    );
}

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
    const narrow = useSyncExternalStore(subscribeToViewport, () => window.innerWidth < 1024, () => false);
    const columns = useMemo<ColumnDef<Row>[]>(() => [
        {
            id: "po_number",
            header: "Nomor / Draf",
            enableHiding: false,
            enablePinning: false,
            cell: ({ row: { original: po } }) => (
                <div className="flex max-w-56 flex-col items-start gap-1 whitespace-normal font-bold [overflow-wrap:anywhere]">
                    {has(poPermission(po.category, "read")) ? (
                        <Link to="/purchase/po/$slug" params={{ slug: po.slug }} hash={detailHash(po)} className="text-info hover:underline">
                            {formatPoNumberLabel(po)}
                        </Link>
                    ) : formatPoNumberLabel(po)}
                    <SupplierChange po={po} />
                </div>
            ),
        },
        {
            id: "approval_kind",
            meta: { label: "Jenis" },
            header: "Jenis",
            cell: ({ row }) => PURCHASE_ORDER_APPROVAL_KIND_LABELS[row.original.approval_kind ?? "NEW_PO"],
        },
        {
            id: "date",
            header: "Tanggal",
            cell: ({ row }) => formatCalendarDate(row.original.po_date),
        },
        {
            id: "supplier",
            header: "Supplier",
            cell: ({ row }) => (
                <div className="max-w-64 whitespace-normal [overflow-wrap:anywhere]">
                    <p className="font-bold">{row.original.supplier.name}</p>
                    <p className="text-[11px] text-muted-foreground">{row.original.category}</p>
                </div>
            ),
        },
        {
            id: "requester",
            header: "Diajukan oleh",
            cell: ({ row }) => {
                const requester = requesterOf(row.original);
                return (
                    <div className="flex max-w-64 flex-col whitespace-normal [overflow-wrap:anywhere]">
                        <span>{requester.name}</span>
                        {requester.at && <span className="text-[11px] text-muted-foreground">{requester.at.toLocaleString("id-ID")}</span>}
                    </div>
                );
            },
        },
        {
            id: "total_amount",
            meta: { label: "Total" },
            header: () => <span className="ml-auto">Total</span>,
            cell: ({ row }) => <div className="text-right font-bold tabular-nums">{approvalTotal(row.original)}</div>,
        },
        {
            id: "actions",
            header: "Detail",
            enableHiding: false,
            enablePinning: false,
            meta: { headerClassName: "w-16 [&_div]:justify-center" },
            cell: ({ row }) => has(poPermission(row.original.category, "read")) ? <DetailLink po={row.original} /> : null,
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
                {filtered ? "Tidak ada PO yang cocok dengan pencarian atau filter ini." : (
                    <>
                        <span className="block font-semibold text-balance text-foreground">Tidak ada PO yang menunggu keputusan Anda.</span>
                        <span className="mt-1 block text-balance">PO yang Anda ajukan sendiri dapat dipantau melalui tab Waiting Approval.</span>
                    </>
                )}
            </p>
        );
    } else if (narrow) {
        listState = (
            <div className="grid min-w-0 grid-cols-1 gap-3">
                {data.map((po) => <ApprovalCard key={po.slug} po={po} canRead={has(poPermission(po.category, "read"))} />)}
            </div>
        );
    }

    return (
        <div className="min-w-0 [&_td]:px-3 [&_td]:py-2 [&_td]:text-xs [&_td]:text-foreground [&_th]:px-3 [&_th]:py-2.5 [&_tbody]:bg-card">
            <DataTable
                tableId="purchase-po-approval"
                renderToolbar={renderToolbar}
                alternateBody={listState}
                centerPins={FIXED_COLUMNS}
                showPagination={!isError && total > 0}
                pageSizeLabel="Baris per halaman"
                fitContent
                columns={columns}
                data={data}
                page={page}
                pageSize={pageSize}
                total={total}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
            />
        </div>
    );
}
