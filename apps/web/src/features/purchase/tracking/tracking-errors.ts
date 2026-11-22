import { ApiClientError } from "@/lib/api";

/**
 * An error that ends access to the data: the session is gone (401), the grant or the category scope is gone (403), or
 * the record no longer exists for this identity (404). The screens hide cached data and write controls for it. Any
 * other failure (network, timeout, 5xx) is temporary: cached data and an open draft stay, with a retry.
 */
export function isTerminalTrackingError(error: unknown): boolean {
    return error instanceof ApiClientError && (error.status === 401 || error.status === 403 || error.status === 404);
}

export const TRACKING_DENIED_MESSAGE = "PO tidak ditemukan atau Anda tidak memiliki akses";
