import { PURCHASE_TRACKING_ERROR_CODE } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

/** A message above the item list: `reload` adds the action `Muat ulang` (an answer that is not certain, DS-M07). */
export type TrackingStatusNotice = { message: string; reload: boolean };

export const TRACKING_STATUS_STALE_MESSAGE = "Data item berubah. Periksa baris lalu ulangi.";
export const TRACKING_STATUS_UNCERTAIN_MESSAGE = "Hasil belum pasti. Periksa baris item.";

/**
 * The notice for a failed row save (IP-BR7, PB-BR10). A stale revision (409 `STALE_VERSION`) reads the detail again first. A
 * refusal the server answered (a 4xx with its body, for example 422) is certain. A lost answer, a server error, or an answer
 * without a body is not: the user reads the row again before a retry.
 */
export async function trackingStatusFailureNotice(error: unknown, onReload?: () => Promise<unknown>): Promise<TrackingStatusNotice> {
    if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === PURCHASE_TRACKING_ERROR_CODE.STALE_VERSION) {
        try {
            await onReload?.();
        } catch {
            // The row stays as it is; the notice below still asks the user to check it.
        }
        return { message: TRACKING_STATUS_STALE_MESSAGE, reload: false };
    }
    if (error instanceof ApiClientError && error.status >= 400 && error.status < 500 && error.body !== undefined) return { message: error.message, reload: false };
    return { message: TRACKING_STATUS_UNCERTAIN_MESSAGE, reload: true };
}
