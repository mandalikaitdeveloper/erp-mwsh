import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { apiErrorCode, type ApiClientError } from "@/lib/api";

// po-draft-idempotency ui.md → Messages (BR11, DS-W03): a create has no version, so its 409 is never a version conflict.
const IDEMPOTENCY_CONFLICT_MESSAGE =
    "Draf PO belum disimpan karena penyimpanan sebelumnya memakai data yang berbeda. Periksa daftar Draf PO agar tidak ganda, lalu simpan lagi.";
const ALLOCATION_OVERFLOW_MESSAGE = "Alokasi melebihi sisa Work Order yang disetujui. Kurangi alokasi, lalu simpan lagi.";

/** Toast text for a 409 on draft create: mapped by error code, else the server message. */
export function createConflictMessage(error: ApiClientError): string {
    const code = apiErrorCode(error);
    if (code === PURCHASE_ORDER_ERROR_CODE.IDEMPOTENCY_CONFLICT) return IDEMPOTENCY_CONFLICT_MESSAGE;
    if (code === PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW) return ALLOCATION_OVERFLOW_MESSAGE;
    return error.message || "Gagal menyimpan PO";
}
