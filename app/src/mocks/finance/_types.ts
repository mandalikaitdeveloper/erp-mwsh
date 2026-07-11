// Shared types for finance mock pipeline
// Field names match expected BE snake_case convention

export type InvoiceStatus = "BELUM_BAYAR" | "SEBAGIAN" | "LUNAS" | "JATUH_TEMPO";
export type CashTipe = "MASUK" | "KELUAR";
export type JournalStatus = "DRAFT" | "POSTED" | "REVERSED";

export type APInvoice = {
    id: number;
    ref_no: string;
    supplier: string;
    tgl_invoice: string;
    jatuh_tempo: string;
    total_amount: number;
    paid_amount: number;
    notes: string;
    status: InvoiceStatus;
    created_at: string;
};

export type ARInvoice = {
    id: number;
    ref_no: string;
    pelanggan: string;
    tgl_invoice: string;
    jatuh_tempo: string;
    total_amount: number;
    paid_amount: number;
    notes: string;
    status: InvoiceStatus;
    created_at: string;
};

export type CashEntry = {
    id: number;
    ref_no: string;
    tanggal: string;
    keterangan: string;
    referensi: string;
    tipe: CashTipe;
    nominal: number;
    notes: string;
    created_at: string;
};

export type JournalLine = {
    id: string;
    account_code: string;
    account_name: string;
    debit: number;
    kredit: number;
    notes: string;
};

export type Journal = {
    id: number;
    ref_no: string;
    tanggal: string;
    keterangan: string;
    lines: JournalLine[];
    status: JournalStatus;
    created_at: string;
};

// ─── Status display maps ─────────────────────────────────────────────────────

export const INVOICE_STATUS_CLS: Record<InvoiceStatus, string> = {
    BELUM_BAYAR: "bg-yellow-100 text-yellow-700 border-yellow-200",
    SEBAGIAN: "bg-amber-100 text-amber-700 border-amber-200",
    LUNAS: "bg-emerald-100 text-emerald-700 border-emerald-200",
    JATUH_TEMPO: "bg-red-100 text-red-700 border-red-200",
};

export const INVOICE_STATUS_LBL: Record<InvoiceStatus, string> = {
    BELUM_BAYAR: "Belum Bayar",
    SEBAGIAN: "Sebagian",
    LUNAS: "Lunas",
    JATUH_TEMPO: "Jatuh Tempo",
};

export const JOURNAL_STATUS_CLS: Record<JournalStatus, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700 border-zinc-200",
    POSTED: "bg-emerald-100 text-emerald-700 border-emerald-200",
    REVERSED: "bg-red-100 text-red-700 border-red-200",
};

export const JOURNAL_STATUS_LBL: Record<JournalStatus, string> = {
    DRAFT: "Draft",
    POSTED: "Diposting",
    REVERSED: "Dibalik",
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

export function invoiceSisa(inv: APInvoice | ARInvoice): number {
    return inv.total_amount - inv.paid_amount;
}

export function resolveInvoiceStatus(paid: number, total: number, jatuh_tempo: string): InvoiceStatus {
    if (paid >= total) return "LUNAS";
    if (paid > 0) return "SEBAGIAN";
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(jatuh_tempo);
    if (due < today) return "JATUH_TEMPO";
    return "BELUM_BAYAR";
}

export function journalTotalDebit(lines: JournalLine[]): number {
    return lines.reduce((s, l) => s + l.debit, 0);
}

export function journalTotalKredit(lines: JournalLine[]): number {
    return lines.reduce((s, l) => s + l.kredit, 0);
}
