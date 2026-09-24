import { cn } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

const STATUS_STYLES: Record<string, string> = {
    DRAFT: "border-border bg-muted text-muted-foreground",
    PENDING_APPROVAL: "border-warning/25 bg-warning/10 text-warning",
    ORDERED: "border-info/25 bg-info/10 text-info",
    PARTIALLY_RECEIVED: "border-warning/25 bg-warning/10 text-warning",
    RECEIVED: "border-success/25 bg-success/10 text-success",
    CANCELLED: "border-destructive/25 bg-destructive/10 text-destructive",
};

const STATUS_LABELS: Record<string, string> = {
    DRAFT: "Draft",
    PENDING_APPROVAL: "Menunggu Approval",
    ORDERED: "Ordered",
    PARTIALLY_RECEIVED: "Sebagian",
    RECEIVED: "Diterima",
    CANCELLED: "Batal",
};

export function PurchaseOrderStatusBadge({ status }: { status: ResponsePurchaseOrderDTO["status"] }) {
    return (
        <span
            className={cn(
                "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap",
                STATUS_STYLES[status] ?? "border-border bg-muted text-muted-foreground",
            )}
        >
            {STATUS_LABELS[status] ?? status}
        </span>
    );
}
