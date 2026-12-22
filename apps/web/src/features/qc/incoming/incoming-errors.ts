import { ApiClientError } from "@/lib/api";

export function terminalIncomingError(error: unknown) {
  return error instanceof ApiClientError && (error.status === 403 || error.status === 404);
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
