import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { RECOMMENDATION_ERROR_CODE, SIGN_OFF_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiErrorCode, ApiClientError } from "@/lib/api";

// The backend refuses a sign or revoke under act-as with this code (middleware/act-as.ts).
const ACT_AS_BLOCKED = "ACT_AS_BLOCKED";

/** The text of a 409 from an old action of a legacy unit that finished (BR27, ui.md → Blocking indicators). */
export const LEGACY_CLOSED_MESSAGE = "Unit lama sudah selesai. Tidak ada aksi lagi.";

export const isSignOffStale = (error: unknown): boolean => apiErrorCode(error) === SIGN_OFF_ERROR_CODE.SIGN_OFF_STALE;

/** A finished legacy unit refuses every old action with a 409 and this code (BR27, T91). Another status never reads as that refusal. */
export const isLegacyClosed = (error: unknown): boolean =>
    error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LEGACY_CLOSED;

/** The toast text of a failed sign or revoke (ui.md → Sign dialog, Revoke dialog). */
export function signOffErrorMessage(error: unknown): string {
    const code = apiErrorCode(error);
    if (code === ACT_AS_BLOCKED) return "Tanda tangan tidak bisa dilakukan saat act-as";
    if (isLegacyClosed(error)) return LEGACY_CLOSED_MESSAGE;
    if (code === SIGN_OFF_ERROR_CODE.SIGN_OFF_NO_WORK_ORDER) return "Belum ada Work Order untuk ditandatangani";
    if (code === RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_ALL_APPROVED) return "Semua WO harus disetujui dulu";
    if (code === RECOMMENDATION_ERROR_CODE.RECOMMENDATION_HAS_PO) return "Sudah ada PO untuk WO unit ini";
    if (code === RECOMMENDATION_ERROR_CODE.RECOMMENDATION_LOCKED) return "Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.";
    if (code === RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_RELEASED) return "WO belum dirilis ke Purchase";
    return error instanceof ApiClientError && error.message ? error.message : "Gagal memproses tanda tangan";
}
