import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";

/** The allocation was refused because the WO changed under the buyer: the version or the remaining quantity is stale. */
export const isAllocationConflict = (error: unknown): boolean =>
    error instanceof ApiClientError
    && (error.status === 409 || apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW);

export function addToDraftErrorMessage(error: unknown): string {
    if (!(error instanceof ApiClientError)) return "Gagal menambahkan RM ke PO";
    if (apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW) return "Qty melebihi sisa Work Order yang belum masuk PO. Kurangi qty sampai sisa Work Order.";
    return error.status === 409 ? "Draf PO berubah oleh proses lain, coba lagi" : error.message;
}
