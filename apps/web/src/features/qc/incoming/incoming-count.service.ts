import { apiFetch } from "@/lib/api";
import type { RequestQCIncomingCountCorrectionDTO, RequestQCIncomingCountDTO } from "@erp/shared/qc/incoming/incoming-count.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { incomingPath, parseIncoming } from "./incoming-request";

// One lot per request, with its boxes (docs/modules/qc/lot-inspection/api.md → Count request). A lost answer is reported as
// ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
const post = async (path: string, body: object, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  parseIncoming(await apiFetch<unknown>(path, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }));

export const count = (slug: string, body: RequestQCIncomingCountDTO, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  post(incomingPath(slug, "counts"), body, isCurrent);

/** Koreksi Hitung: reverses the last count of the lot and stores its new one. */
export const correctCount = (slug: string, body: RequestQCIncomingCountCorrectionDTO, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  post(incomingPath(slug, "corrections"), body, isCurrent);
