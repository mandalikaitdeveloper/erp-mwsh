// Shared types for manufacturing mock pipeline
// Field names match expected BE snake_case convention

export type WOStatus = "DRAFT" | "RELEASED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type ResultStatus = "DRAFT" | "CONFIRMED";
export type QCStatus = "PENDING" | "PASSED" | "FAILED" | "PARTIAL";

export type WO = {
    id: number;
    ref_no: string;
    fg_id: number;
    fg_name: string;
    fg_code: string;
    qty_order: number;
    start_date: string;
    due_date: string;
    notes: string;
    status: WOStatus;
    created_at: string;
};

export type ProductionResult = {
    id: number;
    ref_no: string;
    wo_id: number | null;
    wo_ref: string | null;
    fg_id: number;
    fg_name: string;
    fg_code: string;
    qty_plan: number;
    qty_actual: number;
    qty_reject: number;
    batch_no: string;
    production_date: string;
    notes: string;
    status: ResultStatus;
    created_at: string;
};

export type QCRecord = {
    id: number;
    ref_no: string;
    hasil_id: number | null;
    hasil_ref: string | null;
    wo_id: number | null;
    wo_ref: string | null;
    fg_id: number;
    fg_name: string;
    fg_code: string;
    batch_no: string;
    qty_check: number;
    qty_pass: number;
    qty_fail: number;
    checked_by: string;
    check_date: string;
    notes: string;
    status: QCStatus;
    created_at: string;
};

// ─── Status display maps ─────────────────────────────────────────────────────

export const WO_STATUS_CLS: Record<WOStatus, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700 border-zinc-200",
    RELEASED: "bg-blue-100 text-blue-700 border-blue-200",
    IN_PROGRESS: "bg-amber-100 text-amber-700 border-amber-200",
    COMPLETED: "bg-emerald-100 text-emerald-700 border-emerald-200",
    CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
};

export const WO_STATUS_LBL: Record<WOStatus, string> = {
    DRAFT: "Draft",
    RELEASED: "Dirilis",
    IN_PROGRESS: "Berjalan",
    COMPLETED: "Selesai",
    CANCELLED: "Dibatalkan",
};

export const RESULT_STATUS_CLS: Record<ResultStatus, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700 border-zinc-200",
    CONFIRMED: "bg-emerald-100 text-emerald-700 border-emerald-200",
};

export const RESULT_STATUS_LBL: Record<ResultStatus, string> = {
    DRAFT: "Draft",
    CONFIRMED: "Dikonfirmasi",
};

export const QC_STATUS_CLS: Record<QCStatus, string> = {
    PENDING: "bg-yellow-100 text-yellow-700 border-yellow-200",
    PASSED: "bg-emerald-100 text-emerald-700 border-emerald-200",
    FAILED: "bg-red-100 text-red-700 border-red-200",
    PARTIAL: "bg-amber-100 text-amber-700 border-amber-200",
};

export const QC_STATUS_LBL: Record<QCStatus, string> = {
    PENDING: "Menunggu",
    PASSED: "Lolos",
    FAILED: "Gagal",
    PARTIAL: "Sebagian",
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

export function fmtQty(n: number): string {
    return new Intl.NumberFormat("id-ID").format(n);
}
