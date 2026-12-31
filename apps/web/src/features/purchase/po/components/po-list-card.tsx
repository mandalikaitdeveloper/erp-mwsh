import { Link } from "@tanstack/react-router";
import type { PurchaseOrderPanelRequest } from "./po-action-panels";
import { PurchaseOrderRowActions } from "./po-row-actions";
import { Checkbox } from "@/components/ui/checkbox";
import { cn, CURRENCY_SYMBOL, formatCalendarDate, formatCurrencyAmount, formatIdr, formatQuantity } from "@/lib/utils";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PoSourceBadge } from "./po-source-badge";
import { PoPriorityBadge } from "./po-priority-badge";
import { PurchaseOrderRowState } from "./po-list-states";
import { PoProcessDeadlineStatus } from "./po-process-deadline";
import { poProcessDeadline, poProcessDeadlineText } from "../po-process-deadline";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { formatPoNumberLabel } from "../po-number-label";
import { PurchaseOrderItemsDialog } from "./po-items-dialog";

/** One line: the label and date at the start, the object status at the end. */
function DeadlineRow({ po }: { po: ResponsePurchaseOrderDTO }) {
    const result = poProcessDeadline(po, new Date());
    if (result === null) return null;
    const { label, date } = poProcessDeadlineText(result);
    return (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 gap-1 whitespace-nowrap">
                <span className="truncate text-muted-foreground">{label}</span>
                <span className="shrink-0 text-foreground">{date}</span>
            </span>
            <PoProcessDeadlineStatus result={result} className="shrink-0 whitespace-nowrap" />
        </div>
    );
}

/**
 * `showEstimate`: tab `Ordered` only (BR14). `showDeadline`: tabs Draft, Waiting Approval, and Revision.
 * `onSelectedChange`: tabs Draft and Revision only (BR12); it adds the selection checkbox of the card, like the
 * selection column of the table. `onOpenPanel`: the menu "Pilih aksi" of a draft (draft-move-panel BR1).
 */
export function PurchaseOrderListCard({ po, showEstimate = false, showDeadline = false, selected = false, onSelectedChange, onOpenPanel }: {
    po: ResponsePurchaseOrderDTO;
    showEstimate?: boolean;
    showDeadline?: boolean;
    selected?: boolean;
    onSelectedChange?: (checked: boolean) => void;
    onOpenPanel?: (request: PurchaseOrderPanelRequest) => void;
}) {
    const { hasAll } = usePermissions();
    const canRead = hasAll(purchaseCapabilityPermissions(po.category, "read"));
    const label = formatPoNumberLabel(po);
    return (
        <article className={cn("min-w-0 rounded-md border bg-card px-3 pb-3 pt-1 sm:px-4", selected && "border-primary bg-muted")}>
            <div className="flex min-h-11 items-center gap-2">
                {onSelectedChange && (
                    <label className="-mx-2 flex size-11 shrink-0 cursor-pointer items-center justify-center">
                        <Checkbox
                            checked={selected}
                            onCheckedChange={(checked) => onSelectedChange(checked === true)}
                            aria-label={po.po_number ? `Pilih ${label}` : `Pilih ${label} ${po.supplier.name}`}
                        />
                    </label>
                )}
                {canRead && (
                    <Link
                        to="/purchase/po/$slug"
                        params={{ slug: po.slug }}
                        className="flex min-h-11 min-w-0 items-center text-xs font-bold uppercase text-info hover:underline [overflow-wrap:anywhere] sm:text-sm"
                    >
                        {label}
                    </Link>
                )}
                <div className="ml-auto flex shrink-0 items-center">
                    <PurchaseOrderStatusBadge status={po.status} />
                    {canRead && <div className="-mr-3"><PurchaseOrderRowActions po={po} onOpenPanel={onOpenPanel} /></div>}
                </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">{po.supplier.name}</p>
                    {po.supplier.code && <p className="text-xs text-muted-foreground">{po.supplier.code}</p>}
                </div>
                <div className="text-right">
                    <p className="text-xs font-medium text-muted-foreground">Qty pesan</p>
                    <p className="font-bold tabular-nums">{formatQuantity(po.ordered_qty)}</p>
                </div>
            </div>
            <div className="mt-2 empty:hidden"><PurchaseOrderRowState po={po} /></div>
            {showDeadline && <DeadlineRow po={po} />}
            <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-3 max-sm:[&_[data-slot=badge]]:text-[11px]">
                    <span className="w-full text-xs text-muted-foreground sm:w-auto">{formatCalendarDate(new Date(po.po_date))}</span>
                    <PoSourceBadge source={po.source} />
                    <PoPriorityBadge summary={po.priority_summary} />
                </div>
                {canRead && <div className="shrink-0 [&_button]:min-h-11"><PurchaseOrderItemsDialog po={po} /></div>}
            </div>
            {showEstimate && (
                <p className="mt-2 text-xs text-muted-foreground">
                    <span>Estimasi Selesai</span>{" "}
                    {po.estimated_completion_date == null ? "LT belum diisi" : formatCalendarDate(po.estimated_completion_date)}
                </p>
            )}
            {po.status !== "DRAFT" && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs tabular-nums">
                    <span>Diterima <b>{formatQuantity(po.net_received_qty)}</b></span>
                    <span>Open <b>{formatQuantity(po.open_qty)}</b></span>
                    <div className="ml-auto text-right">
                        <span className="mr-1 text-muted-foreground">{CURRENCY_SYMBOL[po.currency]}</span>
                        <b>{formatCurrencyAmount(po.total_amount, po.currency)}</b>
                        {po.currency !== "IDR" && <p className="text-muted-foreground">{formatIdr(po.total_amount_idr)}</p>}
                    </div>
                </div>
            )}
        </article>
    );
}
