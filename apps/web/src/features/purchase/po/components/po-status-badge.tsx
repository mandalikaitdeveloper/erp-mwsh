import { cn } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    PURCHASE_ORDER_STATUS_STYLES,
    purchaseOrderStatusLabel,
} from "../po.labels";

export function PurchaseOrderStatusBadge({ status }: { status: ResponsePurchaseOrderDTO["status"] }) {
    return (
        <span
            className={cn(
                "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest whitespace-nowrap",
                PURCHASE_ORDER_STATUS_STYLES[status] ?? "border-border bg-muted text-muted-foreground",
            )}
        >
            {purchaseOrderStatusLabel(status)}
        </span>
    );
}
