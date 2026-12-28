import {
    ResponseMergeSchema,
    type RequestMergeDTO,
    type RequestMergePreviewDTO,
    type ResponseMergeDTO,
    type ResponseMergePreviewDTO,
} from "@erp/shared/purchase/po/merge/merge.schema";
import { apiFetch } from "@/lib/api";

// draft-flexibility api.md → Endpoints. `/merge` mounts before the `/:slug` handlers on the server (route order).
const BASE = "/purchase/po/merge";

/** Read-only plan of a merge. A POST because the body holds up to 10 drafts; it writes nothing. */
export const previewMerge = (body: RequestMergePreviewDTO): Promise<ResponseMergePreviewDTO> =>
    apiFetch<ResponseMergePreviewDTO>(`${BASE}/preview`, { method: "POST", json: body });

// A signed action (S11): the identity guard and the lost-answer error (FS12); an unreadable answer stays uncertain.
export const mergeDrafts = (body: RequestMergeDTO, isCurrent?: () => boolean): Promise<ResponseMergeDTO> =>
    apiFetch<unknown>(BASE, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseMergeSchema.parse(response));
