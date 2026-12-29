import {
    ResponseSplitSchema,
    type RequestSplitDTO,
    type RequestSplitPreviewDTO,
    type ResponseSplitDTO,
    type ResponseSplitPreviewDTO,
} from "@erp/shared/purchase/po/split/split.schema";
import { apiFetch } from "@/lib/api";

// draft-flexibility api.md → Endpoints. The write stays on the PO resource that owns the invariant (D12–D14).
const BASE = "/purchase/po";

/** Read-only plan of a split. A POST because the body holds up to 10 parts; it writes nothing. */
export const previewSplit = (slug: string, body: RequestSplitPreviewDTO): Promise<ResponseSplitPreviewDTO> =>
    apiFetch<ResponseSplitPreviewDTO>(`${BASE}/${encodeURIComponent(slug)}/split/preview`, { method: "POST", json: body });

// A signed action (S11): the identity guard and the lost-answer error (FS12); an unreadable answer stays uncertain.
export const splitDraft = (slug: string, body: RequestSplitDTO, isCurrent?: () => boolean): Promise<ResponseSplitDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/split`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseSplitSchema.parse(response));
