import type { RecommendationHistoryEventDTO, ResponseRecommendationHistoryRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { PRIORITY_LABELS, RM_PRIORITY_LABELS } from "@/features/forecast/rm/components/priority-labels";
import { formatQuantity } from "@/lib/utils";

/** The text of each history event (api.md → History events, ui.md:127). Exhaustive over the `@erp/shared` list. */
export const HISTORY_EVENT_LABELS: Record<RecommendationHistoryEventDTO, string> = {
    SUBMITTED: "Diajukan",
    APPROVED: "Disetujui",
    MAKER_REVOKED: "Tanda tangan dibatalkan (Dibuat oleh)",
    APPROVER_REVOKED: "Tanda tangan dibatalkan (Diketahui oleh)",
    REJECTED: "Ditolak",
    REVISED: "Revisi dimulai",
    EMPTY_CONFIRMED: "Kosong dikonfirmasi",
    EMPTY_ENDED: "Konfirmasi kosong berakhir",
    WO_CREATED: "WO dibuat",
    WO_QUANTITY_UPDATED: "Qty WO diubah",
    WO_PRIORITY_UPDATED: "Priority Diubah",
    WO_APPROVED: "WO disetujui",
    WO_RESET: "WO direset",
    DRAFT_PO_CREATED: "Draft PO dibuat",
    PO_ALLOCATED: "PO dialokasikan",
    DRAFT_PO_DELETED: "Draft PO dihapus",
    WO_MOVED_OUT: "WO pindah keluar",
    WO_MOVED_IN: "WO pindah masuk",
};

export const RM_HISTORY_EVENT_LABELS = {
    ...HISTORY_EVENT_LABELS,
    SUBMITTED: "Rekomendasi diajukan",
    APPROVED: "Rekomendasi disetujui",
    REJECTED: "Rekomendasi ditolak",
    MAKER_REVOKED: "Tanda tangan pembuat dibatalkan",
    APPROVER_REVOKED: "Tanda tangan pemeriksa dibatalkan",
    WO_QUANTITY_UPDATED: "Jumlah WO diubah",
    WO_PRIORITY_UPDATED: "Prioritas WO diubah",
    PO_ALLOCATED: "WO masuk PO",
};

/** Keep the email for revoked signatures even when a display name exists. */
export function historyActor(row: ResponseRecommendationHistoryRowDTO) {
    return row.event === "MAKER_REVOKED" || row.event === "APPROVER_REVOKED" ? row.actor_email : row.actor_name ?? row.actor_email;
}

/** The note of a WO change row that was stored before the deploy (A29, AC48b). */
export const HISTORY_UNKNOWN_UNIT_NOTE = "Dicatat sebelum pembaruan, ditampilkan di unit saat ini";

type HistoryValues = ResponseRecommendationHistoryRowDTO["before"];

/** The compact view shows initial and unchanged values once. Keep both sides of a change. */
export function historyChangeLines(before: HistoryValues, after: HistoryValues, responsive = false): string[] {
    const lines: string[] = [];
    if (before?.quantity !== undefined || after?.quantity !== undefined) {
        const value = formatQuantity(after?.quantity);
        const single = before?.quantity === undefined || before.quantity === after?.quantity;
        if (responsive && single) lines.push(`Jumlah ${value}`);
        else lines.push(`${responsive ? "Jumlah" : "Qty:"} ${formatQuantity(before?.quantity)} → ${value}`);
    }
    if (before?.priority !== undefined || after?.priority !== undefined) {
        const labels = responsive ? RM_PRIORITY_LABELS : PRIORITY_LABELS;
        const label = (priority: NonNullable<HistoryValues>["priority"]): string => (priority ? labels[priority] : "–");
        const single = before?.priority === undefined || before.priority === after?.priority;
        if (responsive && single) lines.push(label(after?.priority));
        else lines.push(`${responsive ? "" : "Priority: "}${label(before?.priority)} → ${label(after?.priority)}`);
    }
    return lines;
}

/** The document reference of a row: the PO number (or the slug of a draft), the supplier, or the WO id. */
export function historyReference(row: ResponseRecommendationHistoryRowDTO): string | null {
    const parts: string[] = [];
    if (row.po_number ?? row.po_slug) parts.push(row.po_number ?? row.po_slug ?? "");
    if (row.supplier_name) parts.push(row.supplier_name);
    if (row.work_order_id !== null) parts.push(`WO ${row.work_order_id}`);
    if (row.item) parts.push(`${row.item.sku} (${row.item.name})`);
    return parts.length > 0 ? parts.join(" · ") : null;
}
