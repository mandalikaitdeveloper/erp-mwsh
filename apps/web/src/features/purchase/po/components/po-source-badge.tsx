import type { PurchaseOrderSourceDTO } from "@erp/shared";
import { Badge } from "@/components/ui/badge";
import { PURCHASE_ORDER_SOURCE_LABELS } from "../po.labels";

interface PoSourceBadgeProps {
    source: PurchaseOrderSourceDTO;
}

/** The source of a PO: "Work Order" when any line holds a WO allocation, else "Manual" (BR3). Neutral: the text carries the meaning. */
export function PoSourceBadge({ source }: PoSourceBadgeProps) {
    return <Badge variant="outline" className="border-border bg-muted text-muted-foreground">{PURCHASE_ORDER_SOURCE_LABELS[source]}</Badge>;
}
