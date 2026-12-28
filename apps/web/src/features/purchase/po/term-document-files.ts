import {
    PURCHASE_TERM_DOCUMENT_MAX_BYTES,
    PURCHASE_TERM_DOCUMENT_MIME_TYPES,
} from "@erp/shared/purchase/po/term-document/term-document.schema";
import { PurchaseOrderTermDocumentType, type PurchaseOrderTermDocumentTypeDTO } from "@erp/shared/enums";

export const TERM_DOCUMENT_ACCEPT = PURCHASE_TERM_DOCUMENT_MIME_TYPES.join(",");
const SUPPORTED: readonly string[] = PURCHASE_TERM_DOCUMENT_MIME_TYPES;

// Client-side UX check only; the server re-validates size, MIME and magic bytes.
export function validateTermDocumentFile(file: File): string | null {
    if (file.size === 0) return "File kosong";
    if (file.size > PURCHASE_TERM_DOCUMENT_MAX_BYTES) return "Ukuran maksimal 50 MB";
    if (!SUPPORTED.includes(file.type)) return "Format harus PDF, JPEG, PNG, atau WebP";
    return null;
}

export function defaultTermDocumentTitle(fileName: string): string {
    const dot = fileName.lastIndexOf(".");
    const base = dot > 0 ? fileName.slice(0, dot) : fileName;
    return base.trim().slice(0, 120);
}

export const defaultTermDocumentType = (termStatus: "PAID" | "UNPAID"): PurchaseOrderTermDocumentTypeDTO =>
    termStatus === "PAID" ? "PAYMENT_PROOF" : "SUPPLIER_INVOICE";

export function formatFileSize(bytes: number): string {
    const units = ["B", "KB", "MB"] as const;
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export const TERM_DOCUMENT_TYPE_LABELS: Record<PurchaseOrderTermDocumentTypeDTO, string> = {
    SUPPLIER_INVOICE: "Invoice Supplier",
    PAYMENT_PROOF: "Bukti Pembayaran",
    OTHER: "Lainnya",
};

export const TERM_DOCUMENT_TYPE_OPTIONS = PurchaseOrderTermDocumentType.map((value) => ({ value, label: TERM_DOCUMENT_TYPE_LABELS[value] }));
