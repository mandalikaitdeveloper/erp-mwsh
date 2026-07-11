// Shared types for consolidation mock pipeline
// Field names match expected BE snake_case convention

// ─── FFO ──────────────────────────────────────────────────────────────────────

export type FFOStatus = "ON_TRACK" | "BEHIND" | "COMPLETED";

export const FFO_STATUS_CLS: Record<FFOStatus, string> = {
    ON_TRACK: "bg-green-100 text-green-700 border-green-200",
    BEHIND: "bg-red-100 text-red-700 border-red-200",
    COMPLETED: "bg-blue-100 text-blue-700 border-blue-200",
};
export const FFO_STATUS_LBL: Record<FFOStatus, string> = {
    ON_TRACK: "On Track",
    BEHIND: "Behind",
    COMPLETED: "Selesai",
};

export type ConsolFFO = {
    id: number;
    produk: string;
    periode: string;
    qty_plan: number;
    qty_aktual: number;
    status: FFOStatus;
    created_at: string;
};

// ─── Impor ─────────────────────────────────────────────────────────────────────

export type ImporStatus = "ON_TRANSIT" | "CUSTOMS" | "ARRIVED" | "CANCELLED";

export const IMPOR_STATUS_CLS: Record<ImporStatus, string> = {
    ON_TRANSIT: "bg-blue-100 text-blue-700 border-blue-200",
    CUSTOMS: "bg-amber-100 text-amber-700 border-amber-200",
    ARRIVED: "bg-green-100 text-green-700 border-green-200",
    CANCELLED: "bg-zinc-100 text-zinc-600 border-zinc-200",
};
export const IMPOR_STATUS_LBL: Record<ImporStatus, string> = {
    ON_TRANSIT: "On Transit",
    CUSTOMS: "Bea Cukai",
    ARRIVED: "Tiba",
    CANCELLED: "Dibatalkan",
};

export type ConsolImpor = {
    id: number;
    ref_no: string;
    supplier: string;
    produk: string;
    qty: number;
    etd: string;
    eta: string;
    status: ImporStatus;
    created_at: string;
};

// ─── Lokal ─────────────────────────────────────────────────────────────────────

export type LokalStatus = "PENDING" | "PROSES" | "SELESAI" | "DIBATALKAN";

export const LOKAL_STATUS_CLS: Record<LokalStatus, string> = {
    PENDING: "bg-yellow-100 text-yellow-700 border-yellow-200",
    PROSES: "bg-blue-100 text-blue-700 border-blue-200",
    SELESAI: "bg-green-100 text-green-700 border-green-200",
    DIBATALKAN: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

export type ConsolLokal = {
    id: number;
    ref_no: string;
    supplier: string;
    produk: string;
    qty: number;
    tgl_pesan: string;
    tgl_terima: string;
    status: LokalStatus;
    created_at: string;
};

// ─── Supplier ─────────────────────────────────────────────────────────────────

export type SupplierStatus = "AKTIF" | "SELESAI" | "DIBATALKAN";

export const SUPPLIER_STATUS_CLS: Record<SupplierStatus, string> = {
    AKTIF: "bg-green-100 text-green-700 border-green-200",
    SELESAI: "bg-blue-100 text-blue-700 border-blue-200",
    DIBATALKAN: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

export type ConsolSupplier = {
    id: number;
    supplier: string;
    total_po: number;
    total_nilai: string;
    periode: string;
    status: SupplierStatus;
};

// ─── Tester ───────────────────────────────────────────────────────────────────

export type TesterStatus = "PENDING" | "DIKIRIM" | "DITERIMA" | "DIBATALKAN";

export const TESTER_STATUS_CLS: Record<TesterStatus, string> = {
    PENDING: "bg-yellow-100 text-yellow-700 border-yellow-200",
    DIKIRIM: "bg-blue-100 text-blue-700 border-blue-200",
    DITERIMA: "bg-green-100 text-green-700 border-green-200",
    DIBATALKAN: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

export type ConsolTester = {
    id: number;
    ref_no: string;
    distributor: string;
    produk: string;
    qty: number;
    periode: string;
    status: TesterStatus;
    created_at: string;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function fmtDate(d: string): string {
    if (!d) return "-";
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y, m - 1, day).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}
