import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderListRowDTO } from "../po.service";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

export function PurchaseOrderListCard({ po }: { po: ResponsePurchaseOrderListRowDTO }) {
    return (
        <article className="rounded-md border border-border bg-card p-4 shadow-none">
            <div className="flex items-center justify-between gap-2">
                <Link
                    to="/purchase/po/$slug"
                    params={{ slug: po.slug }}
                    className="font-mono text-xs font-semibold text-info hover:underline"
                >
                    {po.po_number ?? "Draft"}
                </Link>
                <PurchaseOrderStatusBadge status={po.status} />
            </div>
            <p className="mt-1 text-sm font-medium">{po.supplier.name}</p>
            <p className="text-xs text-muted-foreground">
                {new Date(po.po_date).toLocaleDateString("id-ID")} · {po.item_count} item
            </p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                    <dt className="text-[10px] text-muted-foreground">Order</dt>
                    <dd className="font-mono text-xs">{po.ordered_qty}</dd>
                </div>
                <div>
                    <dt className="text-[10px] text-muted-foreground">Terima</dt>
                    <dd className="font-mono text-xs">{po.net_received_qty}</dd>
                </div>
                <div>
                    <dt className="text-[10px] text-muted-foreground">Open</dt>
                    <dd className="font-mono text-xs font-semibold">{po.open_qty}</dd>
                </div>
            </dl>
        </article>
    );
}