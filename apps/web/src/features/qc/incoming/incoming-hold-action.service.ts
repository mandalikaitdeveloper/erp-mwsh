import { apiFetch } from "@/lib/api";
import type { RequestQCHoldActionDTO } from "@erp/shared/qc/incoming/incoming-hold-action.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { incomingPath, parseIncoming } from "./incoming-request";

// The four Berita Acara texts of one HOLD (docs/modules/qc/form-templates/api.md → Change request). A lost answer is reported as
// ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
const patch = async (path: string, body: RequestQCHoldActionDTO, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  parseIncoming(await apiFetch<unknown>(path, { method: "PATCH", json: body, isCurrent, throwOnUnknownOutcome: true }));

export const updateDecisionTexts = (slug: string, decisionSlug: string, body: RequestQCHoldActionDTO, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  patch(incomingPath(slug, `decisions/${encodeURIComponent(decisionSlug)}/hold-action`), body, isCurrent);

export const updateCountTexts = (slug: string, countSlug: string, body: RequestQCHoldActionDTO, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  patch(incomingPath(slug, `counts/${encodeURIComponent(countSlug)}/hold-action`), body, isCurrent);
