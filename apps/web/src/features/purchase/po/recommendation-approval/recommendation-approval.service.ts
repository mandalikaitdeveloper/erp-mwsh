import {
    ResponseRecommendationApproveSchema,
    type RequestRecommendationApproveDTO,
    type RequestRecommendationApprovePreviewDTO,
    type ResponseRecommendationApproveDTO,
    type ResponseRecommendationApprovePreviewDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { apiFetch } from "@/lib/api";

// The approve (level 2) and its preview: purchase/po owns them because the approve creates Draft POs (api.md, D12–D14).
const BASE = "/purchase/po/recommendation-approval";

/** Read-only plan of an approve. A POST because the body holds up to 200 units; it writes nothing. */
export const preview = (body: RequestRecommendationApprovePreviewDTO): Promise<ResponseRecommendationApprovePreviewDTO> =>
    apiFetch<ResponseRecommendationApprovePreviewDTO>(`${BASE}/preview`, { method: "POST", json: body });

// A signed action (S11): the identity guard and the lost-answer error (FS12); an unreadable answer stays uncertain.
export const approve = (body: RequestRecommendationApproveDTO, isCurrent?: () => boolean): Promise<ResponseRecommendationApproveDTO> =>
    apiFetch<unknown>(`${BASE}/approve`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseRecommendationApproveSchema.parse(response));
