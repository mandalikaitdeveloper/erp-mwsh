// Shared types for purchase mock pipeline
// Field names match expected BE snake_case convention

export type RFQStatus = "DRAFT" | "SENT" | "QUOTED" | "CANCELLED";
export type POStatus = "DRAFT" | "CONFIRMED" | "PARTIAL" | "RECEIVED" | "CANCELLED";
export type ReceiptStatus = "DRAFT" | "CONFIRMED";

export type RFQItem = {
    id: string;
    rm_id: number;
    rm_name: string;
    rm_unit: string;
    qty: number;
    uom: string;
    notes: string;
};

export type RFQ = {
    id: number;
    ref_no: string;
    supplier: string;
    due_date: string;
    notes: string;
    items: RFQItem[];
    status: RFQStatus;
    created_at: string;
};

export type POItem = {
    id: string;
    rm_id: number;
    rm_name: string;
    rm_unit: string;
    qty: number;
    unit_price: number;
    uom: string;
    received_qty: number;
    notes: string;
};

export type PO = {
    id: number;
    ref_no: string;
    rfq_id: number | null;
    rfq_ref: string | null;
    supplier: string;
    delivery_date: string;
    notes: string;
    items: POItem[];
    status: POStatus;
    created_at: string;
};

export type ReceiptItem = {
    id: string;
    rm_id: number;
    rm_name: string;
    rm_unit: string;
    expected_qty: number;
    received_qty: number;
    batch_no: string;
    notes: string;
};

export type Receipt = {
    id: number;
    ref_no: string;
    po_id: number | null;
    po_ref: string | null;
    supplier: string;
    received_date: string;
    notes: string;
    items: ReceiptItem[];
    status: ReceiptStatus;
    created_at: string;
};

// ─── Status display maps ─────────────────────────────────────────────────────

export const RFQ_STATUS_CLS: Record<RFQStatus, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700 border-zinc-200",
    SENT: "bg-blue-100 text-blue-700 border-blue-200",
    QUOTED: "bg-emerald-100 text-emerald-700 border-emerald-200",
    CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
};

export const RFQ_STATUS_LBL: Record<RFQStatus, string> = {
    DRAFT: "Draft",
    SENT: "Terkirim",
    QUOTED: "Diquotasi",
    CANCELLED: "Dibatalkan",
};

export const PO_STATUS_CLS: Record<POStatus, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700 border-zinc-200",
    CONFIRMED: "bg-blue-100 text-blue-700 border-blue-200",
    PARTIAL: "bg-amber-100 text-amber-700 border-amber-200",
    RECEIVED: "bg-emerald-100 text-emerald-700 border-emerald-200",
    CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
};

export const PO_STATUS_LBL: Record<POStatus, string> = {
    DRAFT: "Draft",
    CONFIRMED: "Dikonfirmasi",
    PARTIAL: "Sebagian",
    RECEIVED: "Diterima",
    CANCELLED: "Dibatalkan",
};

export const RECEIPT_STATUS_CLS: Record<ReceiptStatus, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700 border-zinc-200",
    CONFIRMED: "bg-emerald-100 text-emerald-700 border-emerald-200",
};

export const RECEIPT_STATUS_LBL: Record<ReceiptStatus, string> = {
    DRAFT: "Draft",
    CONFIRMED: "Dikonfirmasi",
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function fmtDate(d: string): string {
    if (!d) return "-";
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y, m - 1, day).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

export function fmtCurrency(n: number): string {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
}

export function poTotal(items: POItem[]): number {
    return items.reduce((s, i) => s + i.qty * i.unit_price, 0);
}
