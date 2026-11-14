import type { PurchaseOrderCategoryDTO, PurchaseOrderStatusDTO } from "@erp/shared";

export const PURCHASE_ORDER_CATEGORY_LABELS: Record<PurchaseOrderCategoryDTO, string> = {
    FRAGRANCE: "Fragrance",
    LOCAL: "Lokal",
    IMPORT: "Impor",
};

export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatusDTO, string> = {
    DRAFT: "Draf",
    PENDING_APPROVAL: "Menunggu Persetujuan",
    ORDERED: "Dipesan",
    PARTIALLY_RECEIVED: "Sebagian Diterima",
    RECEIVED: "Diterima",
    CANCELLED: "Dibatalkan",
};

export const PURCHASE_ORDER_STATUS_STYLES: Record<PurchaseOrderStatusDTO, string> = {
    DRAFT: "border-border bg-muted text-muted-foreground",
    PENDING_APPROVAL: "border-warning/25 bg-warning/10 text-warning",
    ORDERED: "border-info/25 bg-info/10 text-info",
    PARTIALLY_RECEIVED: "border-warning/25 bg-warning/10 text-warning",
    RECEIVED: "border-success/25 bg-success/10 text-success",
    CANCELLED: "border-destructive/25 bg-destructive/10 text-destructive",
};

export const PURCHASE_ORDER_STATUS_TONES: Record<PurchaseOrderStatusDTO, string> = {
    DRAFT: "border-muted-foreground text-muted-foreground",
    PENDING_APPROVAL: "border-warning text-warning",
    ORDERED: "border-primary text-primary",
    PARTIALLY_RECEIVED: "border-warning text-warning",
    RECEIVED: "border-success text-success",
    CANCELLED: "border-destructive text-destructive",
};

export function purchaseOrderStatusLabel(status: PurchaseOrderStatusDTO | string): string {
    return (PURCHASE_ORDER_STATUS_LABELS as Record<string, string>)[status] ?? status;
}
