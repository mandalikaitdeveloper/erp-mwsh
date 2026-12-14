import { PURCHASE_TRACKING_ERROR_CODE } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

/**
 * An error that ends access to the data: the session is gone (401), the grant or the category scope is gone (403), or
 * the record no longer exists for this identity (404). The screens hide cached data and write controls for it. Any
 * other failure (network, timeout, 5xx) is temporary: cached data and an open draft stay, with a retry.
 */
export function isTerminalTrackingError(error: unknown): boolean {
    return error instanceof ApiClientError && (error.status === 401 || error.status === 403 || error.status === 404);
}

export const TRACKING_DENIED_MESSAGE = "PO tidak ditemukan atau Anda tidak memiliki akses";

/**
 * BR22: a shipment save with a file or a destination on a PO with item lines is refused with 409 until the QC of items
 * ships (S4-2). The refusal is definite and comes before any write, so the form stays open with its data. It is not a
 * terminal access error and a replay never expects it.
 */
export function isQcItemFlowPendingError(error: unknown): boolean {
    return error instanceof ApiClientError
        && error.status === 409
        && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.QC_ITEM_FLOW_PENDING;
}

export const QC_ITEM_FLOW_PENDING_MESSAGE =
    "Pengiriman item belum bisa disimpan dengan dokumen atau tujuan gudang. Alur QC item belum tersedia.";
