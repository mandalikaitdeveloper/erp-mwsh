import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { apiErrorCode, type ApiClientError } from "@/lib/api";

// po-draft-idempotency ui.md → Messages (BR11, DS-W03): a create has no version, so its 409 is never a version conflict.
const IDEMPOTENCY_CONFLICT_MESSAGE =
    "Draf PO belum disimpan karena penyimpanan sebelumnya memakai data yang berbeda. Periksa daftar Draf PO agar tidak ganda, lalu simpan lagi.";
const ALLOCATION_OVERFLOW_MESSAGE = "Alokasi melebihi sisa Work Order yang disetujui. Kurangi alokasi, lalu simpan lagi.";

// The codes of a 409 that means "the draft changed since this page read it": the replace and the submit answer them (BB74).
// Any other 409 (for example WORK_ORDER_ALLOCATION_OVERFLOW) is no stale draft: it shows its own message.
const VERSION_CONFLICT_CODES: readonly string[] = ["STALE_PURCHASE_ORDER_VERSION", "STALE_RM_WORK_ORDER"];

/** True for a 409 that asks the buyer to reload the draft (the version-conflict notice). */
export function isVersionConflict(error: ApiClientError): boolean {
    return error.status === 409 && VERSION_CONFLICT_CODES.includes(apiErrorCode(error) ?? "");
}

/** Toast text for a 409 on draft create: mapped by error code, else the server message. */
export function createConflictMessage(error: ApiClientError): string {
    const code = apiErrorCode(error);
    if (code === PURCHASE_ORDER_ERROR_CODE.IDEMPOTENCY_CONFLICT) return IDEMPOTENCY_CONFLICT_MESSAGE;
    if (code === PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_ALLOCATION_OVERFLOW) return ALLOCATION_OVERFLOW_MESSAGE;
    return error.message || "Gagal menyimpan PO";
}
