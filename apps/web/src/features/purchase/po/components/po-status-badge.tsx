import { Badge } from "@/components/ui/badge";
import type { ResponsePurchaseOrderListRowDTO } from "../po.service";

const STATUS_STYLES: Record<string, string> = {
    DRAFT: "bg-muted text-muted-foreground border-border",
    ORDERED: "bg-info/10 text-info border-info/30",
    PARTIALLY_RECEIVED: "bg-warning/10 text-warning border-warning/30",
    RECEIVED: "bg-success/10 text-success border-success/30",
    CANCELLED: "bg-destructive/10 text-destructive border-destructive/30",
};

const STATUS_LABELS: Record<string, string> = {
    DRAFT: "Draft",
    ORDERED: "Ordered",
    PARTIALLY_RECEIVED: "Sebagian",
    RECEIVED: "Diterima",
    CANCELLED: "Batal",
};

export function PurchaseOrderStatusBadge({ status }: { status: ResponsePurchaseOrderListRowDTO["status"] }) {
    return (
        <Badge variant="outline" className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${STATUS_STYLES[status] ?? ""}`}>
            {STATUS_LABELS[status] ?? status}
        </Badge>
    );
}
