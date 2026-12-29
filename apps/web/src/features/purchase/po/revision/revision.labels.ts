import type { PurchaseOrderRevisionStatusDTO, PurchaseOrderRevisionTypeDTO } from "@erp/shared/enums";

/** ui.md U6: the type text of a revision on the banner, the section, and the panel. The key type is the shared enum (FU07). */
export const PURCHASE_ORDER_REVISION_TYPE_LABELS: Record<PurchaseOrderRevisionTypeDTO, string> = {
    AMEND: "Revisi",
    SPLIT: "Split A/B",
    CANCEL_REMAINDER: "Cancel Sisa",
};

/** ui.md → PO detail, section "Revisi PO": the status text of a revision row. */
export const PURCHASE_ORDER_REVISION_STATUS_LABELS: Record<PurchaseOrderRevisionStatusDTO, string> = {
    PENDING: "Menunggu Persetujuan",
    APPLIED: "Berlaku",
    RETURNED: "Dikembalikan",
    WITHDRAWN: "Ditarik",
};

// DS-C08: warning for a waiting row, success for an applied row, muted for a closed row without effect.
export const PURCHASE_ORDER_REVISION_STATUS_STYLES: Record<PurchaseOrderRevisionStatusDTO, string> = {
    PENDING: "border-warning/25 bg-warning/10 text-warning",
    APPLIED: "border-success/25 bg-success/10 text-success",
    RETURNED: "border-border bg-muted text-muted-foreground",
    WITHDRAWN: "border-border bg-muted text-muted-foreground",
};
