import type { PurchaseOrderCategoryDTO, PurchaseOrderSourceDTO, PurchaseOrderStatusDTO } from "@erp/shared";
import type { RM_WORK_ORDER_PRIORITY } from "@erp/shared/enums";
import type { PurchaseOrderPrioritySummaryDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderApprovalKindDTO } from "@erp/shared/purchase/po/revision/revision.schema";

/** The Priority of a Work Order, as the PO line "Sumber" shows its stored snapshot (BR22, AC15c). The type is the shared enum, so a new value breaks the build. */
export const RM_WORK_ORDER_PRIORITY_LABELS: Record<(typeof RM_WORK_ORDER_PRIORITY)[number], string> = {
    PRIORITY: "Priority",
    NON_PRIORITY: "Non-Priority",
};

/** BR3: a PO with any WO allocation (`FORECAST_WORK_ORDER`, `MIXED`) reads "Work Order"; the badge set stays open for a later source. */
export const PURCHASE_ORDER_SOURCE_LABELS: Record<PurchaseOrderSourceDTO, string> = {
    MANUAL: "Manual",
    FORECAST_WORK_ORDER: "Work Order",
    MIXED: "Work Order",
};

/** The kind of an approval inbox row (ui.md → Approval inbox, BR21, BR23, BR25). The type is the shared enum, so a new kind breaks the build. */
export const PURCHASE_ORDER_APPROVAL_KIND_LABELS: Record<PurchaseOrderApprovalKindDTO, string> = {
    NEW_PO: "PO Baru",
    REVISION: "Revisi",
    SPLIT: "Split A/B",
    CANCEL_REMAINDER: "Cancel Sisa",
};

/** BR4: the Priority of all lines of a PO. */
export const PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS: Record<PurchaseOrderPrioritySummaryDTO, string> = {
    PRIORITY: "Priority",
    NON_PRIORITY: "Non-Priority",
    MIXED: "Mixed Priority",
};

// DS-C08: the warning pair marks Priority, muted marks Non-Priority, a warning outline marks Mixed (ui.md → Decisions).
export const PURCHASE_ORDER_PRIORITY_SUMMARY_STYLES: Record<PurchaseOrderPrioritySummaryDTO, string> = {
    PRIORITY: "border-warning/25 bg-warning/10 text-warning",
    NON_PRIORITY: "border-border bg-muted text-muted-foreground",
    MIXED: "border-warning bg-transparent text-warning",
};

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
