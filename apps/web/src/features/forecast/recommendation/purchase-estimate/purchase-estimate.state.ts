import type { ResponseRecommendationPurchaseEstimateDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";

export const UNIT_NOT_APPROVED_TEXT = "Unit belum disetujui Manager SC";
export const UNIT_LEGACY_OPEN_TEXT = "Unit alur lama belum selesai";
export const NO_APPROVED_WORK_ORDER_TEXT = "Tidak ada WO yang disetujui pada unit ini";

/**
 * Why the unit shows no rows, or null when it shows rows (BR9). The page prints it in the card and the table, and CSV and
 * Print PDF are disabled with it. UX only: the server sends no row for a unit that is not approved.
 */
export function purchaseEstimateBlockedReason(data: Pick<ResponseRecommendationPurchaseEstimateDTO, "rows_state" | "rows">): string | null {
    if (data.rows_state === "NOT_APPROVED") return UNIT_NOT_APPROVED_TEXT;
    if (data.rows_state === "LEGACY_OPEN") return UNIT_LEGACY_OPEN_TEXT;
    return data.rows.length === 0 ? NO_APPROVED_WORK_ORDER_TEXT : null;
}
