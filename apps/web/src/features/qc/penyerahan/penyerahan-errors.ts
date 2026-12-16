import { QC_PENYERAHAN_ERROR_CODE } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

export const WAREHOUSE_MAIN_NOT_SET_MESSAGE = "Gudang utama belum diatur";

// BR34: the submit answers 409 when the main holder of the destination type is missing.
export function isWarehouseMainNotSetError(error: unknown): boolean {
  return error instanceof ApiClientError
    && error.status === 409
    && apiErrorCode(error) === QC_PENYERAHAN_ERROR_CODE.WAREHOUSE_MAIN_NOT_SET;
}

// 422: a line above the remaining GOOD (BR39) or an item-unit quantity that is not valid (BR15). They belong to a qty field.
export function isPenyerahanQtyFieldError(error: unknown): boolean {
  const code = apiErrorCode(error);
  return error instanceof ApiClientError
    && error.status === 422
    && (code === QC_PENYERAHAN_ERROR_CODE.QC_PENYERAHAN_QTY_INVALID || code === QC_PENYERAHAN_ERROR_CODE.QC_ITEM_UNIT_QTY_INVALID);
}

export const STALE_VERSION_MESSAGE = "Data berubah, muat ulang";

// The toast text of an error that has no field: 409 STALE_VERSION gets the reload text (the hook reloads the document);
// every other error shows the server message (WAREHOUSE_MAIN_NOT_SET, STOCK_INSUFFICIENT, STOCK_WAREHOUSE_FROZEN, ...).
export function penyerahanToastMessage(error: unknown): string {
  if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === QC_PENYERAHAN_ERROR_CODE.STALE_VERSION) {
    return STALE_VERSION_MESSAGE;
  }
  return error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.";
}

// D12: a submit of a document that is not DRAFT, a reverse of one that is not POSTED, and a print of a DRAFT.
export function isPenyerahanStateInvalidError(error: unknown): boolean {
  return error instanceof ApiClientError
    && error.status === 409
    && apiErrorCode(error) === QC_PENYERAHAN_ERROR_CODE.QC_PENYERAHAN_STATE_INVALID;
}
