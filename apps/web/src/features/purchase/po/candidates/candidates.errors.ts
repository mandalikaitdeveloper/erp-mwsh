import { ApiClientError, apiErrorCode } from "@/lib/api";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { RECOMMENDATION_ERROR_CODE } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";

/** Text of ui.md → Blocking indicators for a request of an old action on a finished legacy unit (BR27). */
export const LEGACY_CLOSED_MESSAGE = "Unit lama sudah selesai. Tidak ada aksi lagi.";

/** The old action was refused with 409 `RECOMMENDATION_LEGACY_CLOSED`: the legacy unit has no action left (PJ2, BR27). */
export const isLegacyClosed = (error: unknown): boolean =>
    error instanceof ApiClientError
    && error.status === 409
    && apiErrorCode(error) === RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_LEGACY_CLOSED;

/** The allocation was refused because the WO changed under the buyer: the version or the remaining quantity is stale. */
export const isAllocationConflict = (error: unknown): boolean =>
    error instanceof ApiClientError
    && (error.status === 409 || apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW);

export function addToDraftErrorMessage(error: unknown): string {
    if (!(error instanceof ApiClientError)) return "Gagal menambahkan RM ke PO";
    if (isLegacyClosed(error)) return LEGACY_CLOSED_MESSAGE;
    if (apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW) return "Qty melebihi sisa Work Order yang belum masuk PO. Kurangi qty sampai sisa Work Order.";
    if (apiErrorCode(error) === RECOMMENDATION_ERROR_CODE.RECOMMENDATION_NOT_RELEASED) return "WO belum dirilis ke Purchase";
    return error.status === 409 ? "Draf PO berubah oleh proses lain, coba lagi" : error.message;
}

/** Text of a failed WO approve, correction save, or correction delete (the three old actions of the WO panel). */
export function candidateActionErrorMessage(error: unknown, fallback: string): string {
    if (!(error instanceof ApiClientError)) return fallback;
    if (isLegacyClosed(error)) return LEGACY_CLOSED_MESSAGE;
    return error.status === 409 ? "Data berubah oleh proses lain. Muat ulang Kebutuhan dari WO lalu coba lagi" : error.message;
}
