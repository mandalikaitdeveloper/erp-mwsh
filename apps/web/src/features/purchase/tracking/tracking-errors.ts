import { QC_ITEM_FLOW_ERROR_CODE } from "@erp/shared/qc/incoming/incoming.schema";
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

export const WAREHOUSE_MAIN_NOT_SET_MESSAGE = "Gudang utama belum diatur";

/**
 * BR13, BR34: a shipment save of an item PO names the main holder of the destination type. Without a holder the save
 * answers 409 before any write, so the form stays open with its data. It is not a terminal access error.
 */
export function isWarehouseMainNotSetError(error: unknown): boolean {
    return error instanceof ApiClientError
        && error.status === 409
        && apiErrorCode(error) === QC_ITEM_FLOW_ERROR_CODE.WAREHOUSE_MAIN_NOT_SET;
}

/** BR13: a destination that is not the main holder of an allowed type answers 422 and maps to the destination field. */
export function isQcDestinationNotAllowedError(error: unknown): boolean {
    return error instanceof ApiClientError
        && error.status === 422
        && apiErrorCode(error) === QC_ITEM_FLOW_ERROR_CODE.QC_DESTINATION_NOT_ALLOWED;
}
