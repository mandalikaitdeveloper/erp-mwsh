import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

export function PurchaseOrderListCard({ po }: { po: ResponsePurchaseOrderDTO }) {
    return (
        <article className="rounded-md border border-border bg-card p-4 shadow-none">
            <div className="flex items-center justify-between gap-2">
                <Link
                    to="/purchase/po/$slug"
                    params={{ slug: po.slug }}
                    className="font-mono text-sm font-bold text-info hover:underline"
                >
                    {po.po_number ?? "Draft"}
                </Link>
                <PurchaseOrderStatusBadge status={po.status} />
            </div>
            <p className="mt-1 text-sm font-bold text-foreground">{po.supplier.name}</p>
            {po.supplier.code && (
                <p className="text-[9px] text-muted-foreground">{po.supplier.code}</p>
            )}
            <p className="mt-1 text-[9px] text-muted-foreground font-semibold">
                {new Date(po.po_date).toLocaleDateString("id-ID")} · {po.item_count} item
            </p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border border-border bg-muted/40 p-2">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Order</dt>
                    <dd className="font-mono text-sm font-bold text-foreground">{po.ordered_qty}</dd>
                </div>
                <div className="rounded-md border border-border bg-muted/40 p-2">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Terima</dt>
                    <dd className="font-mono text-sm font-bold text-foreground">{po.net_received_qty}</dd>
                </div>
                <div className="rounded-md border border-info/25 bg-info/10 p-2">
                    <dt className="text-[10px] font-black uppercase tracking-widest text-info">Open</dt>
                    <dd className="font-mono text-sm font-bold text-info">{po.open_qty}</dd>
                </div>
            </dl>
            <div className="mt-3 flex items-center justify-between gap-2 pt-3 border-t border-border">
                <span className="font-mono text-sm font-bold text-foreground">
                    {po.total_amount_idr.toLocaleString("id-ID")}
                </span>
                <Link to="/purchase/po/$slug" params={{ slug: po.slug }}>
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[10px] px-2 py-0 font-black uppercase text-foreground hover:bg-muted border-border"
                    >
                        <Eye className="h-3.5 w-3.5 mr-1" /> Detail
                    </Button>
                </Link>
            </div>
        </article>
    );
}
