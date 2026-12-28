import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CURRENCY_SYMBOL, formatCalendarDate, formatCurrencyAmount, formatIdr, formatQuantity } from "@/lib/utils";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PoSourceBadge } from "./po-source-badge";
import { PoPriorityBadge } from "./po-priority-badge";
import { PurchaseOrderRowState } from "./po-list-states";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { usePermissions } from "@/features/auth/use.permissions";
import { purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import { formatPoListNumberLabel } from "../po-number-label";
import { PurchaseOrderItemsDialog } from "./po-items-dialog";

/**
 * `showEstimate`: tab `Ordered` only (BR14). `onSelectedChange`: tabs Draft and Revision only (BR12); it adds the selection
 * checkbox of the card, like the selection column of the table.
 */
export function PurchaseOrderListCard({ po, showEstimate = false, selected = false, onSelectedChange }: {
    po: ResponsePurchaseOrderDTO;
    showEstimate?: boolean;
    selected?: boolean;
    onSelectedChange?: (checked: boolean) => void;
}) {
    const { hasAll } = usePermissions();
    const canRead = hasAll(purchaseCapabilityPermissions(po.category, "read"));
    return (
        <article className="rounded-md border border-border bg-card p-4 shadow-none">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    {onSelectedChange && (
                        <Checkbox
                            checked={selected}
                            onCheckedChange={(checked) => onSelectedChange(checked === true)}
                            aria-label={po.po_number ? `Pilih ${po.po_number}` : `Pilih ${formatPoListNumberLabel(po)} ${po.supplier.name}`}
                        />
                    )}
                    {canRead ? <Link
                        to="/purchase/po/$slug"
                        params={{ slug: po.slug }}
                        className="font-mono text-sm font-bold text-info hover:underline"
                    >
                        {formatPoListNumberLabel(po)}
                    </Link> : null}
                    <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase text-muted-foreground">
                        {CURRENCY_SYMBOL[po.currency]}
                    </span>
                </div>
                <PurchaseOrderStatusBadge status={po.status} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <PoSourceBadge source={po.source} />
                <PoPriorityBadge summary={po.priority_summary} />
            </div>
            <div className="mt-1.5 empty:hidden"><PurchaseOrderRowState po={po} /></div>
            <p className="mt-1 text-sm font-bold text-foreground">{po.supplier.name}</p>
            {po.supplier.code && (
                <p className="text-[9px] text-muted-foreground">{po.supplier.code}</p>
            )}
            <p className="mt-1 text-[9px] text-muted-foreground font-semibold">
                {new Date(po.po_date).toLocaleDateString("id-ID")} · {po.item_count} item
            </p>
            {showEstimate && (
                <p className="mt-1 text-[9px] font-semibold text-muted-foreground">
                    <span>Estimasi Selesai</span>{" "}
                    {po.estimated_completion_date == null ? "LT belum diisi" : formatCalendarDate(po.estimated_completion_date)}
                </p>
            )}
            {canRead && <div className="mt-2"><PurchaseOrderItemsDialog po={po} /></div>}
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border border-border bg-muted/40 p-2">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Qty Pesan</dt>
                    <dd className="font-mono text-sm font-bold text-foreground">{formatQuantity(po.ordered_qty)}</dd>
                </div>
                <div className="rounded-md border border-border bg-muted/40 p-2">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Diterima</dt>
                    <dd className="font-mono text-sm font-bold text-foreground">{po.net_received_qty}</dd>
                </div>
                <div className="rounded-md border border-info/25 bg-info/10 p-2">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-info">Open</dt>
                    <dd className="font-mono text-sm font-bold text-info">{formatQuantity(po.open_qty)}</dd>
                </div>
            </dl>
            <div className="mt-3 flex items-center justify-between gap-2 pt-3 border-t border-border">
                <div>
                    <span className="font-mono text-sm font-bold text-foreground">
                        {formatCurrencyAmount(po.total_amount, po.currency)}
                    </span>
                    {po.currency !== "IDR" && (
                        <span className="block text-[10px] text-muted-foreground">
                            {formatIdr(po.total_amount_idr)}
                        </span>
                    )}
                </div>
                {canRead ? <Link to="/purchase/po/$slug" params={{ slug: po.slug }}>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[10px] px-2 py-0 font-black uppercase text-foreground hover:bg-muted border-border"
                    >
                        <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                    </Button>
                </Link> : null}
            </div>
        </article>
    );
}
