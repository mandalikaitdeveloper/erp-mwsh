import type {
    RecommendationActionResultDTO,
    RecommendationBlockerOwnerDTO,
    RecommendationUnitCauseDTO,
    ResponseRecommendationConfirmEmptyDTO,
    ResponseRecommendationRejectDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationApproveDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";

// The text of the "Hasil" body and the rules for its toast (ui.md → Hasil dialog, Setujui dialog, Tolak dialog,
// Konfirmasi Kosong dialog; R37, G5, AC60, AC63, AC64). Dialogs and the Sheet share it.

/** The action of the response: the dialog shows only the counts that the response of that action holds. */
export type RecommendationResultInput =
    | { action: "approve"; response: ResponseRecommendationApproveDTO }
    | { action: "reject"; response: ResponseRecommendationRejectDTO }
    | { action: "confirm-empty"; response: ResponseRecommendationConfirmEmptyDTO };

export const RESULT_LABELS: Record<RecommendationActionResultDTO, string> = {
    APPROVED: "Disetujui",
    ALREADY_APPROVED: "Sudah disetujui",
    CONFIRMED_EMPTY: "Kosong dikonfirmasi",
    SKIPPED: "Dilewati",
    REJECTED: "Ditolak",
};

export interface ResultCount {
    label: string;
    value: number;
}

/** The counts of the response of one action, in the order of ui.md → Hasil dialog (row Counts). */
export function resultCounts(input: RecommendationResultInput): ResultCount[] {
    switch (input.action) {
        case "approve": {
            const { approved_count, already_approved_count, confirmed_empty_count, draft_po_count, skipped_count, results } = input.response;
            // transaction-control BR16: the Draft POs that the approve adjusted. The count shows only when a revision changed a draft.
            const adjusted = results.reduce((sum, row) => sum + (row.adjusted_draft_pos?.length ?? 0), 0);
            return [
                { label: "Disetujui", value: approved_count },
                { label: "Sudah disetujui", value: already_approved_count },
                { label: "Kosong dikonfirmasi", value: confirmed_empty_count },
                { label: "Draft PO dibuat", value: draft_po_count },
                ...(adjusted > 0 ? [{ label: "Draft PO disesuaikan", value: adjusted }] : []),
                { label: "Dilewati", value: skipped_count },
            ];
        }
        case "reject":
            return [{ label: "Ditolak", value: input.response.rejected_count }, { label: "Dilewati", value: input.response.skipped_count }];
        case "confirm-empty":
            return [{ label: "Kosong dikonfirmasi", value: input.response.confirmed_empty_count }, { label: "Dilewati", value: input.response.skipped_count }];
    }
}

export interface ResultCauseText {
    text: string;
    owners: readonly RecommendationBlockerOwnerDTO[];
    action: string;
}

/**
 * The cause of a SKIPPED unit with its owner and action (ui.md → Blocking indicators, the rows with "unit cause" in the
 * column Codes). Exhaustive over `RECOMMENDATION_UNIT_CAUSE`, so a new cause fails to compile until it has its text.
 */
export const RESULT_CAUSE_TEXT: Record<RecommendationUnitCauseDTO, ResultCauseText> = {
    LEGACY: { text: "Unit masih memakai alur lama", owners: ["PPIC", "MANAGER_SC"], action: "Selesaikan di halaman Kandidat WO" },
    WRONG_STAGE: { text: "Tahap unit tidak cocok", owners: ["MANAGER_SC"], action: "Muat ulang daftar" },
    SIGN_OFF_STALE: { text: "Isi berubah setelah diajukan", owners: ["MANAGER_SC"], action: "Tolak, lalu PPIC mengajukan ulang" },
    RM_PERIOD_FINALIZED: { text: "Periode sudah di-finalize", owners: ["ADMIN_FORECAST"], action: "Buka periode (Unfinalize)" },
    SUPPLIER_MISSING: { text: "Supplier belum tersedia", owners: ["PURCHASE"], action: "Atur supplier utama item" },
    SUPPLIER_CHANGED: { text: "Supplier berubah saat diproses — coba lagi", owners: ["MANAGER_SC"], action: "Muat ulang, lalu ulangi" },
    RATE_MISSING: { text: "Kurs belum tersedia", owners: ["ADMIN_KURS"], action: "Perbarui kurs" },
    OPEN_PO: { text: "PO masih berjalan", owners: ["PURCHASE"], action: "Batalkan qty PO atau hapus draft" },
    NOT_EMPTY: { text: "Unit tidak kosong lagi", owners: ["MANAGER_SC"], action: "Muat ulang daftar" },
    EMPTY: { text: "Perlu konfirmasi kosong — Manager SC", owners: ["MANAGER_SC"], action: "Konfirmasi Kosong" },
    ALREADY_APPROVED: { text: "Unit sudah disetujui", owners: ["MANAGER_SC"], action: "Lihat Draft PO" },
    QUANTITY_OVER_LIMIT: { text: "Kuantitas melebihi batas 1.000.000.000", owners: ["PPIC"], action: "Kurangi kuantitas Work Order" },
    // transaction-control (ui.md → Recommendation unit panel, BR16): the revised quantity does not convert exactly to the draft line unit.
    DRAFT_ADJUSTMENT_NOT_EXACT: { text: "Penyesuaian Draft PO tidak bulat pada satuan baris. Ubah qty WO.", owners: ["PPIC"], action: "Ubah qty WO" },
};

/**
 * The success toast of a run, or null when its count is 0. The count decides, never the other fields: a run that
 * confirmed only empty units says "200 unit kosong dikonfirmasi" and never "0 unit disetujui" (AC63, AC64, AC60).
 */
export function recommendationResultToast(input: RecommendationResultInput): string | null {
    switch (input.action) {
        case "approve": {
            const { approved_count, draft_po_count, confirmed_empty_count } = input.response;
            const approved = approved_count > 0 ? `${approved_count} unit disetujui, ${draft_po_count} Draft PO dibuat` : null;
            const empty = confirmed_empty_count > 0 ? `${confirmed_empty_count} unit kosong dikonfirmasi` : null;
            return approved && empty ? `${approved}. ${empty}` : (approved ?? empty);
        }
        case "reject":
            return input.response.rejected_count > 0 ? `${input.response.rejected_count} unit ditolak` : null;
        case "confirm-empty":
            return input.response.confirmed_empty_count > 0 ? `${input.response.confirmed_empty_count} unit kosong dikonfirmasi` : null;
    }
}

/**
 * True when the "Hasil" dialog opens: a skipped unit, a failed row, or (for Setujui) an already approved unit. It never
 * opens by the value of `approved_count` alone, so a clean run shows the toast and no dialog (G5, AC60, AC63, AC64).
 */
export function shouldOpenRecommendationResult(input: RecommendationResultInput): boolean {
    const failedRow = input.response.results.some((row) => row.result === "SKIPPED");
    if (input.action === "approve") return input.response.skipped_count > 0 || input.response.already_approved_count > 0 || failedRow;
    return input.response.skipped_count > 0 || failedRow;
}
