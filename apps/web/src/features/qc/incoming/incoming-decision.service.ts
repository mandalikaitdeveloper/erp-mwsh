import { apiFetch } from "@/lib/api";
import {
  ResponseQCIncomingSamplingPlansSchema,
  type QCIncomingDecisionItemInputDTO,
  type RequestQCIncomingDTO,
  type ResponseQCIncomingDTO,
  type ResponseQCIncomingSamplingPlansDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { INCOMING_INVALID, incomingPath, parseIncoming } from "./incoming-request";
import { parseQCResponse } from "./qc-response";

// The plan of each decidable lot from one PUBLISHED version that the user chose (sampling-standard-simplify BR12).
export const samplingPlans = async (slug: string, standard: string, isCurrent: () => boolean): Promise<ResponseQCIncomingSamplingPlansDTO> =>
  parseQCResponse(
    ResponseQCIncomingSamplingPlansSchema,
    await apiFetch<unknown>(incomingPath(slug, "sampling-plans"), { searchParams: { standard }, isCurrent }),
    INCOMING_INVALID,
  );

// The request body follows the field picks of apps/api qc/incoming/incoming.decision.route.ts.
// A lost answer is reported as ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
export const decide = async (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key">
    & Required<Pick<RequestQCIncomingDTO, "expected_version">>
    & { decision_items: QCIncomingDecisionItemInputDTO[] },
  isCurrent: () => boolean,
): Promise<ResponseQCIncomingDTO> => parseIncoming(await apiFetch<unknown>(incomingPath(slug, "decisions"), {
  method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true,
}));
