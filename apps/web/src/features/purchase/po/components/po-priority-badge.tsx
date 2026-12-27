import type { PurchaseOrderPrioritySummaryDTO } from "@erp/shared/purchase/po/po.schema";
import { Badge } from "@/components/ui/badge";
import { PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS, PURCHASE_ORDER_PRIORITY_SUMMARY_STYLES } from "../po.labels";

interface PoPriorityBadgeProps {
    summary: PurchaseOrderPrioritySummaryDTO | null | undefined;
}

/** The Priority of all lines of a PO (BR4). A PO with 0 lines (`null`) or an old read (`undefined`) shows no badge. */
export function PoPriorityBadge({ summary }: PoPriorityBadgeProps) {
    if (summary === null || summary === undefined) return null;
    return <Badge variant="outline" className={PURCHASE_ORDER_PRIORITY_SUMMARY_STYLES[summary]}>{PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS[summary]}</Badge>;
}
