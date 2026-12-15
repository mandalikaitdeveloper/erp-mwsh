import { QC_ITEM_FLOW_ERROR_CODE } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";

// BR13: a Terima Fisik destination that is not the main holder of an allowed type answers 422 on the item Tujuan.
export function isQcDestinationNotAllowedError(error: unknown): boolean {
  return error instanceof ApiClientError
    && error.status === 422
    && apiErrorCode(error) === QC_ITEM_FLOW_ERROR_CODE.QC_DESTINATION_NOT_ALLOWED;
}

export function terminalIncomingError(error: unknown) {
  return error instanceof ApiClientError && (error.status === 403 || error.status === 404);
}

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
