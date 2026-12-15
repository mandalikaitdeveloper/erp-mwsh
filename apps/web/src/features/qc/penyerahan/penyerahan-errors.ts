import { QC_PENYERAHAN_ERROR_CODE } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

export const WAREHOUSE_MAIN_NOT_SET_MESSAGE = "Gudang utama belum diatur";

// BR34: the submit answers 409 when the main holder of the destination type is missing.
export function isWarehouseMainNotSetError(error: unknown): boolean {
  return error instanceof ApiClientError
    && error.status === 409
    && apiErrorCode(error) === QC_PENYERAHAN_ERROR_CODE.WAREHOUSE_MAIN_NOT_SET;
}

// D12: a submit of a document that is not DRAFT, a reverse of one that is not POSTED, and a print of a DRAFT.
export function isPenyerahanStateInvalidError(error: unknown): boolean {
  return error instanceof ApiClientError
    && error.status === 409
    && apiErrorCode(error) === QC_PENYERAHAN_ERROR_CODE.QC_PENYERAHAN_STATE_INVALID;
}
