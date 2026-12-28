import type { PurchaseOrderPaymentRecordStatusDTO } from "@erp/shared/enums";
import type { PurchasePaymentTermStatusDTO } from "@erp/shared/purchase/payment/payment-term-status";
import type { PaymentTab } from "./payment-search";

/** Indonesian labels of the term status (BR24). "Terlambat" stays the ETA label of PO Tracking, never a payment label. */
export const PAYMENT_STATUS_LABELS: Record<PurchasePaymentTermStatusDTO, string> = {
    NOT_SCHEDULED: "Belum Dijadwalkan",
    SCHEDULED: "Terjadwal",
    UPCOMING: "Segera Jatuh Tempo",
    DUE_TODAY: "Jatuh Tempo Hari Ini",
    OVERDUE: "Lewat Jatuh Tempo",
    PAID: "Lunas",
};

export type PaymentTone = "success" | "warning" | "danger" | "info" | "neutral";

export const PAYMENT_STATUS_TONE: Record<PurchasePaymentTermStatusDTO, PaymentTone> = {
    NOT_SCHEDULED: "neutral",
    SCHEDULED: "info",
    UPCOMING: "warning",
    DUE_TODAY: "warning",
    OVERDUE: "danger",
    PAID: "success",
};

export const PAYMENT_TONE_CLASSES: Record<PaymentTone, string> = {
    success: "border-success/25 bg-success/10 text-success",
    warning: "border-warning/25 bg-warning/10 text-warning",
    danger: "border-destructive/25 bg-destructive/10 text-destructive",
    info: "border-info/25 bg-info/10 text-info",
    neutral: "border-border bg-muted text-muted-foreground",
};

/** Status of a payment row in the history (`Aktif` / `Dibatalkan`). */
export const PAYMENT_RECORD_STATUS_LABELS: Record<PurchaseOrderPaymentRecordStatusDTO, string> = {
    ACTIVE: "Aktif",
    CANCELLED: "Dibatalkan",
};

export const PAYMENT_RECORD_STATUS_TONE: Record<PurchaseOrderPaymentRecordStatusDTO, PaymentTone> = {
    ACTIVE: "success",
    CANCELLED: "neutral",
};

export const PAYMENT_FLAG_PARTIALLY_PAID = "Dibayar Sebagian";
export const PAYMENT_FLAG_MISSING_INVOICE = "Invoice Belum Ada";

export const PAYMENT_TAB_LABELS: Record<PaymentTab, string> = {
    terms: "Termin",
    payments: "Riwayat Pembayaran",
    invoices: "Monitoring Invoice",
    forecast: "Forecast",
};

export const PAYMENT_INVOICE_FILTER_LABELS = {
    all: "Semua",
    missing: PAYMENT_FLAG_MISSING_INVOICE,
    present: "Sudah Ada Invoice",
} as const;

/** The muted second line of the column `Jatuh Tempo` from `days_to_due` (ui.md → Tab `Termin`). */
export function paymentDueHint(daysToDue: number | null): string | null {
    if (daysToDue === null) return null;
    if (daysToDue === 0) return "Hari ini";
    return daysToDue > 0 ? `H-${daysToDue}` : `Lewat ${-daysToDue} hari`;
}
