import { apiErrorCode, ApiClientError } from "@/lib/api";

/** Error code of an RM Issuance write while FG Forecast is active (BR3): a 409 of the API, a failed import job of the worker. */
export const RM_ISSUANCE_DISABLED_CODE = "RM_ISSUANCE_DISABLED";

/** Toast of a rejected save, lock, or unlock. */
export const RM_ISSUANCE_DISABLED_TOAST = "RM Issuance nonaktif karena FG Forecast aktif";

/** Message of the import panel when the worker rejected the job. */
export const RM_IMPORT_CANCELLED_MESSAGE = "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.";

/** True for the 409 `RM_ISSUANCE_DISABLED` answer of an RM Issuance write. Any other error is not this rejection. */
export function isRmIssuanceDisabledError(error: unknown): boolean {
    return error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === RM_ISSUANCE_DISABLED_CODE;
}
