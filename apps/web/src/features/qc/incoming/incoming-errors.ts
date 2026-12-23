import { QC_ITEM_FLOW_ERROR_CODE } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { showQCApiError } from "../qc-form";

// BR13: a Terima Fisik destination that is not the main holder of an allowed type answers 422 on the item Tujuan.
export function isQcDestinationNotAllowedError(error: unknown): boolean {
  return error instanceof ApiClientError
    && error.status === 422
    && apiErrorCode(error) === QC_ITEM_FLOW_ERROR_CODE.QC_DESTINATION_NOT_ALLOWED;
}

export function terminalIncomingError(error: unknown) {
  return error instanceof ApiClientError && (error.status === 403 || error.status === 404);
}

/** Another save came first: the entries stay, and the Incoming loads again. */
export const COUNT_DATA_CHANGED_CODES: ReadonlySet<string> = new Set(["STALE_VERSION", "QC_LOT_ALREADY_COUNTED"]);
export const countDataChangedMessage = "Data Incoming berubah. Periksa lagi isian Anda.";

/** The same refusal of a "Koreksi Hitung" whose form is gone: it names the next step, because no entries are left to check. */
const correctionNotSavedMessage = "Data Incoming berubah, jadi koreksi Anda belum tersimpan. Tutup dialog, lalu periksa Riwayat.";

/** The message of a refused "Koreksi Hitung" for a dialog that shows no fields any more. The question above 110% ends with its form. */
export function countRefusalMessage(error: ApiClientError): string {
  const code = apiErrorCode(error) ?? "";
  if (COUNT_DATA_CHANGED_CODES.has(code) || code === "QC_COUNT_CONFIRMATION_REQUIRED") return correctionNotSavedMessage;
  let message = error.message;
  showQCApiError(error, (_name, shown) => { message = shown.message ?? message; }, () => null);
  return message;
}

/** The form field of a server error path of the move to a full inspection. Only the reason has one; every other error is a dialog message (FF06). */
export const fullInspectionErrorPath = (path: string): "reason" | null => (path === "reason" ? path : null);

export const decisionReloadMessage = "Keputusan tidak dapat disimpan. Muat ulang halaman, lalu coba lagi.";
export const decisionUncertainMessage = "Status penyimpanan belum pasti";

export function isDecisionPlanFieldError(error: unknown) {
  if (!(error instanceof ApiClientError) || error.status !== 422) return false;
  const body = error.body;
  const details = body && typeof body === "object" && "details" in body ? body.details : null;
  return Array.isArray(details) && details.some(detail => {
    const path = Array.isArray(detail?.path) ? detail.path.join(".") : detail?.path;
    return typeof path === "string" && /^decision_items\.\d+\.sampling_plan_key$/.test(path);
  });
}
