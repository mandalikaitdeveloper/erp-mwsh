import { apiFetch } from "@/lib/api";
import type { QCIncomingCountItemInputDTO, RequestQCIncomingDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { incomingPath, parseIncoming } from "./incoming-request";

// The request body follows the field picks of apps/api qc/incoming/incoming.route.ts.
export const count = async (
  slug: string,
  body: Pick<RequestQCIncomingDTO, "idempotency_key">
    & Required<Pick<RequestQCIncomingDTO, "expected_version" | "expected_po_version">>
    & { count_items: QCIncomingCountItemInputDTO[] },
): Promise<ResponseQCIncomingDTO> => parseIncoming(await apiFetch<unknown>(incomingPath(slug, "counts"), { method: "POST", json: body }));
