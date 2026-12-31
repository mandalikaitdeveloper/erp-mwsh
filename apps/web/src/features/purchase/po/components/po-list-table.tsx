import { type Dispatch, type ReactNode, type SetStateAction, useMemo, useState } from "react";
import type { ColumnDef, RowSelectionState } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { PO_LIST_TABLE_CLASS } from "./po-list-table-style";
import type { PurchaseOrderPanelRequest } from "./po-action-panels";
import { PurchaseOrderRowActions } from "./po-row-actions";
import { DataTable } from "@/components/ui/table/data";
import type { LoadMoreState } from "@/components/ui/table/load-more-status";
import { cn, formatCalendarDate, formatCurrencyAmount, formatIdr, formatQuantity } from "@/lib/utils";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PoSourceBadge } from "./po-source-badge";
import { PoPriorityBadge } from "./po-priority-badge";
import { PurchaseOrderRowState } from "./po-list-states";
import { PoProcessDeadlineValue } from "./po-process-deadline";
import { poProcessDeadline } from "../po-process-deadline";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { PurchaseOrderBulkSubmitAction, withoutSubmitted } from "./po-bulk-submit-dialog";
import { PurchaseOrderMergeAction } from "./po-list-header";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderItemsDialog, PurchaseOrderItemsRow, PurchaseOrderItemsToggle } from "./po-items-dialog";

type Row = ResponsePurchaseOrderDTO;

const DRAFT_COLUMNS = {
    columnVisibility: { net_received_qty: false, open_qty: false, qc: false, total_amount: false },
};
const DOCUMENT_PINS = { left: ["po_number"], right: ["actions"] };
const DRAFT_PINS = { left: ["select", "po_number"], right: ["actions"] };

function EstimatedCompletion({ date }: { date: Date | null }) {
    if (date === null) return <span className="text-xs text-muted-foreground">LT belum diisi</span>;
    return <span className="text-xs font-medium text-foreground tabular-nums">{formatCalendarDate(date)}</span>;
}

function DeadlineCell({ po }: { po: Row }) {
    const result = poProcessDeadline(po, new Date());
    return result === null ? null : <PoProcessDeadlineValue result={result} />;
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
    showDeadline = false,
    expandItems = false,
    selectable = false,
    selection,
    onSelectionChange,
    onOpenPanel,
}: {
    rows: Row[];
    total: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    loadMore?: LoadMoreState;
    renderToolbar?: (settings: ReactNode) => ReactNode;
    /** Tab `Ordered` only (BR14): adds the column `Estimasi Selesai` after `Tanggal PO`. */
    showEstimate?: boolean;
    /** Tabs Draft, Waiting Approval, and Revision: adds the column `Batas Ordered` after `Tanggal PO`. */
    showDeadline?: boolean;
    /** Tabs Draft, Waiting Approval, and Revision: the column `Item` opens the items below the row. The other tabs open a dialog. */
    expandItems?: boolean;
    /** Tabs Draft and Revision only (BR12): adds the selection column and the bulk action "Ajukan Persetujuan" (BR10). */
    selectable?: boolean;
    /** The selection the list owns, so the table and the mobile cards share it. */
    selection?: RowSelectionState;
    onSelectionChange?: Dispatch<SetStateAction<RowSelectionState>>;
    /** Opens a side panel of the list (BR3). Without it a row keeps the detail link, and the toolbar has no "Gabungkan". */
    onOpenPanel?: (request: PurchaseOrderPanelRequest) => void;
}) {
    const { hasAll } = usePermissions();
    const columns = useMemo<ColumnDef<Row>[]>(() => [
        {
            id: "po_number",
            header: "Nomor / Draf",
            enableHiding: false,
            enablePinning: false,
            cell: ({ row }) => (
                <div className="flex min-w-42 max-w-52 flex-col items-start whitespace-normal [overflow-wrap:anywhere]">
                    {hasAll(purchaseCapabilityPermissions(row.original.category, "read")) ? <Link
                        to="/purchase/po/$slug"
                        params={{ slug: row.original.slug }}
                        className="font-bold uppercase text-info hover:underline"
                    >
                        {formatPoNumberLabel(row.original)}
                    </Link> : null}
                    <PurchaseOrderRowState po={row.original} />
                </div>
            ),
        },
        {
            id: "supplier",
            header: "Supplier",
            cell: ({ row }) => (
                <div className="flex min-w-24 max-w-52 flex-col whitespace-normal [overflow-wrap:anywhere]">
                    <span className="font-bold text-foreground">{row.original.supplier.name}</span>
                    {row.original.supplier.code && (
                        <span className="text-[11px] text-muted-foreground">{row.original.supplier.code}</span>
                    )}
                </div>
            ),
        },
        {
            id: "po_date",
            header: "Tanggal PO",
            cell: ({ row }) => formatCalendarDate(new Date(row.original.po_date)),
        },
        ...(showDeadline ? [{
            id: "process_deadline",
            header: "Batas Ordered",
            cell: ({ row }: { row: { original: Row } }) => <DeadlineCell po={row.original} />,
        } satisfies ColumnDef<Row>] : []),
        ...(showEstimate ? [{
            id: "estimated_completion_date",
            header: "Estimasi Selesai",
            cell: ({ row }: { row: { original: Row } }) => <EstimatedCompletion date={row.original.estimated_completion_date ?? null} />,
        } satisfies ColumnDef<Row>] : []),
        {
            id: "source",
            header: "Sumber",
            cell: ({ row }) => <PoSourceBadge source={row.original.source} />,
        },
        {
            id: "priority_summary",
            header: "Priority",
            cell: ({ row }) => <PoPriorityBadge summary={row.original.priority_summary} />,
        },
        {
            id: "status",
            header: "Status",
            cell: ({ row }) => (
                <PurchaseOrderStatusBadge status={row.original.status} />
            ),
        },
        {
            id: "item_count",
            header: "Item",
            cell: ({ row }) => hasAll(purchaseCapabilityPermissions(row.original.category, "read"))
                ? expandItems
                    ? <PurchaseOrderItemsToggle po={row.original} expanded={row.getIsExpanded()} onToggle={() => row.toggleExpanded()} />
                    : <PurchaseOrderItemsDialog po={row.original} />
                : <span className="block text-right text-sm font-bold tabular-nums text-foreground">{row.original.item_count}</span>,
        },
        {
            id: "ordered_qty",
            meta: { label: "Qty Pesan" },
            header: () => <span className="ml-auto">Qty Pesan</span>,
            cell: ({ row }) => <span className="block text-right font-bold tabular-nums text-foreground">{formatQuantity(row.original.ordered_qty)}</span>,
        },
        {
            id: "net_received_qty",
            meta: { label: "Diterima" },
            header: () => <span className="ml-auto">Diterima</span>,
            cell: ({ row }) => <span className="block text-right font-bold tabular-nums text-foreground">{row.original.net_received_qty}</span>,
        },
        {
            id: "open_qty",
            meta: { label: "Open" },
            header: () => <span className="ml-auto">Open</span>,
            cell: ({ row }) => <span className="block text-right font-bold tabular-nums text-info">{formatQuantity(row.original.open_qty)}</span>,
        },
        {
            id: "qc",
            meta: { label: "Sedang Diperiksa / Belum Dikirim" },
            header: () => <span className="ml-auto">Sedang Diperiksa / Belum Dikirim</span>,
            cell: ({ row }) => row.original.qc ? (
                <div className="flex flex-col text-right">
                    <span className="font-bold tabular-nums text-foreground">{row.original.qc.in_qc_qty}</span>
                    <span className="font-mono text-[10px] tabular-nums text-info">Sisa {formatQuantity(row.original.qc.supplier_open_qty)}</span>
                </div>
            ) : <span className="text-xs text-muted-foreground">—</span>,
        },
        {
            id: "total_amount",
            meta: { label: "Total" },
            header: () => <span className="ml-auto">Total</span>,
            cell: ({ row }) => (
                <div className="text-right">
                    <span className="font-bold tabular-nums text-foreground">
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
            // Only the tabs with drafts hold the menu "Pilih aksi" (ui.md → PO list).
            header: selectable ? "Aksi" : "Detail",
            enableHiding: false,
            enablePinning: false,
            meta: { headerClassName: "w-14 [&_div]:justify-center" },
            cell: ({ row }) => hasAll(purchaseCapabilityPermissions(row.original.category, "read"))
                ? <PurchaseOrderRowActions po={row.original} onOpenPanel={onOpenPanel} />
                : null,
        },
    ], [hasAll, showEstimate, showDeadline, expandItems, selectable, onOpenPanel]);

    // The selection is held by the list (shared with the mobile cards), or here when the table stands alone.
    const [ownSelection, setOwnSelection] = useState<RowSelectionState>({});
    const rowSelection = selection ?? ownSelection;
    const setRowSelection = onSelectionChange ?? setOwnSelection;
    const pruneSubmitted = (response: ResponsePurchaseOrderBulkSubmitDTO) => setRowSelection((current) => withoutSubmitted(current, response));

    return (
        <div className={cn("@container", PO_LIST_TABLE_CLASS)}>
            <DataTable
                tableId={selectable ? "purchase-po-drafts" : "purchase-po-list"}
                state={selectable ? DRAFT_COLUMNS : undefined}
                centerPins={selectable ? DRAFT_PINS : DOCUMENT_PINS}
                fitContent
                enableMultiSelect={selectable}
                rowSelection={selectable ? rowSelection : undefined}
                onRowSelectionChange={selectable ? setRowSelection : undefined}
                renderSelectedActions={selectable ? (selectedRows) => (
                    <>
                        <PurchaseOrderBulkSubmitAction rows={selectedRows} onClear={() => setRowSelection({})} onResolved={pruneSubmitted} />
                        <PurchaseOrderMergeAction rows={selectedRows} onOpenPanel={onOpenPanel} />
                    </>
                ) : undefined}
                getRowId={(row) => row.slug}
                renderSubComponent={expandItems ? (row) => <PurchaseOrderItemsRow po={row} /> : undefined}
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
        </div>
    );
}
