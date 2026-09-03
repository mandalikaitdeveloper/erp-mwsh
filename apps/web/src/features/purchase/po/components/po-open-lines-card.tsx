import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ResponsePurchaseOrderOpenLineDTO } from "@erp/shared/purchase/po/open-lines.schema";
import { formatOpenLineEta, isOpenLineEtaOverdue } from "./po-open-lines-eta";
import { PurchaseOrderStatusBadge } from "./po-status-badge";

export function PurchaseOrderOpenLinesCard({ line }: { line: ResponsePurchaseOrderOpenLineDTO }) {
    const quantity = `${line.ordered_qty} / ${line.net_received_qty} / ${line.open_qty}${line.uom ? ` ${line.uom}` : ""}`;
    const eta = line.estimated_arrival_date;
    return (
        <article className="rounded-md border border-border bg-card p-4 shadow-none">
            <div className="flex items-center justify-between gap-2">
                <Link
                    to="/purchase/po/$slug"
                    params={{ slug: line.po_slug }}
                    className="font-mono text-sm font-bold text-info hover:underline"
                >
                    {line.po_number}
                </Link>
                <PurchaseOrderStatusBadge status={line.status} />
            </div>
            <p className="mt-2 text-sm font-bold text-foreground">{line.rm.name}</p>
            <p className="text-[9px] text-muted-foreground">{line.rm.code ?? "-"}</p>
            <p className="mt-2 text-xs font-semibold text-foreground">{line.supplier.name}</p>
            <p className="text-[9px] text-muted-foreground">{line.po_date.toLocaleDateString("id-ID")}</p>
            {eta && (
                <p className="mt-1 text-[9px] font-semibold text-muted-foreground">
                    Estimasi Tiba: {eta.toLocaleDateString("id-ID")}{" "}
                    <span className={cn("font-bold", isOpenLineEtaOverdue(eta) ? "text-destructive" : "text-info")}>
                        ({formatOpenLineEta(eta)})
                    </span>
                </p>
            )}
            <div className="mt-3 rounded-md border border-info/25 bg-info/10 p-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-info">Order / Terima / Open</p>
                <p className="font-mono text-sm font-bold text-info">{quantity}</p>
            </div>
            <div className="mt-3 flex justify-end border-t border-border pt-3">
                <Link to="/purchase/po/$slug" params={{ slug: line.po_slug }}>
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
