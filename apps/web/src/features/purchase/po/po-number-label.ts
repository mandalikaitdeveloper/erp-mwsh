import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

/** Returns the official PO number if available, otherwise 'Draft [slug]'. */
export function formatPoNumberLabel(po: Pick<ResponsePurchaseOrderDTO, "po_number" | "slug">): string {
    return po.po_number ?? `Draft ${po.slug}`;
}

/** The visible identifier of a list row or card (ui.md → PO list): the PO number, or one fixed text for a PO without one. */
export function formatPoListNumberLabel(po: Pick<ResponsePurchaseOrderDTO, "po_number">): string {
    return po.po_number ?? "Draf (belum bernomor)";
}
