import { formatQuantity } from "@/lib/utils";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { stockInsufficientAvailable } from "../stock/stock-insufficient";

/** The refusal of a posting that would take an outlet balance below 0 (BR82). The Saldo comes from the server details (FD09). */
export function outletInsufficientMessage(error: unknown, fallback: number): string {
    return `Stok outlet tidak boleh minus (Saldo: ${formatQuantity(stockInsufficientAvailable(error, fallback), 0)})`;
}

/** The refusal of a write at an outlet set on an integration client (BR16). The web owns the text, not the server fallback. */
export const OUTLET_INTEGRATION_MANAGED = "Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.";
const INTEGRATION_MANAGED_CODE = "STOCK_LOCATION_INTEGRATION_MANAGED";

/** The panel Alert text of a write refused for the integration client, or `null` for any other error. */
export function outletIntegrationManagedMessage(error: unknown): string | null {
    return apiErrorCode(error) === INTEGRATION_MANAGED_CODE ? OUTLET_INTEGRATION_MANAGED : null;
}

/** The text of the toast after a saved adjust (ui.md S7f, Messages). */
export const OUTLET_ADJUST_SAVED = "Stok outlet disesuaikan";
/** The text of the toast after a saved move Good → Return. */
export const OUTLET_CONDITION_SAVED = "Barang dipindah ke Penyimpanan Return";
/** The text of the toast after a saved reversal (the S7e text). */
export const OUTLET_CONDITION_REVERSED = "Dokumen kondisi dibalik";

/** The fixed move of an outlet condition document (BR80). */
export const OUTLET_MOVE_TEXT = "Good → Return";

/** The text of the toast after a saved Retur draft (ui.md S7f, Messages). */
export const OUTLET_RETURN_DRAFT_SAVED = "Draft retur disimpan";
/** The text of the toast after a receipt at an outlet. */
export const OUTLET_RECEIPT_SAVED = "Transfer diterima di outlet";
/** The field error of "Gudang tujuan" for a Gudang that does not supply the outlet (BR79). */
export const OUTLET_WAREHOUSE_NOT_SUPPLYING = "Gudang ini tidak memasok outlet terpilih";
/** The form error for a line whose condition does not go to or from an outlet (BR77, BR78). */
export const OUTLET_CONDITION_NOT_TRANSFERABLE = "Kondisi ini tidak bisa ditransfer ke atau dari outlet";
/** The reversal text for an outlet that is not live. It replaces the Warehouse text of the shared reverse dialog. */
export const OUTLET_LOCATION_INVALID = "Outlet tidak aktif atau sudah dihapus.";

/** The field error of a line above Sisa of Penyimpanan Return at the outlet (BR72). */
export function outletReturnAboveSisaMessage(sisa: number): string {
    return `Melebihi sisa Return (Sisa: ${formatQuantity(sisa, 0)})`;
}

// A failure of the shared reverse dialog. The dialog picks its text by the code of the error body.
interface RejectedAttempt { key: string; error: ApiClientError }
interface WithRejections { firstSendFailure: RejectedAttempt | null; postReplayRejection: RejectedAttempt | null }

const REMAPPED_CODE = "OUTLET_LOCATION_INVALID";

function withOutletText(rejection: RejectedAttempt | null): RejectedAttempt | null {
    if (rejection && apiErrorCode(rejection.error) === INTEGRATION_MANAGED_CODE) {
        // Same reason: the shared dialog has no entry for this code, so it shows the message of the error.
        return { key: rejection.key, error: new ApiClientError(rejection.error.status, OUTLET_INTEGRATION_MANAGED, { code: INTEGRATION_MANAGED_CODE }) };
    }
    if (!rejection || apiErrorCode(rejection.error) !== "STOCK_LOCATION_INVALID") return rejection;
    // The shared dialog has a Warehouse text for this code ("Gudang ... ada di Sampah"). A new code has no entry there,
    // so the dialog shows the message of the error, which is the outlet text.
    return { key: rejection.key, error: new ApiClientError(rejection.error.status, OUTLET_LOCATION_INVALID, { code: REMAPPED_CODE }) };
}

/**
 * The outcome of the outlet reversal with the outlet text for STOCK_LOCATION_INVALID (the Warehouse text is wrong at an outlet).
 * Only the two rejections change; the key stays, so `acknowledge(key)` still clears the held failure.
 */
export function withOutletReverseTexts<T extends WithRejections>(outcome: T): T {
    return { ...outcome, firstSendFailure: withOutletText(outcome.firstSendFailure), postReplayRejection: withOutletText(outcome.postReplayRejection) };
}
