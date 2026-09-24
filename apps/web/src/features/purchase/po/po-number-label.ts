import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

/** Returns the official PO number if available, otherwise 'Draft [slug]'. */
export function formatPoNumberLabel(po: Pick<ResponsePurchaseOrderDTO, "po_number" | "slug">): string {
    return po.po_number ?? `Draft ${po.slug}`;
}
