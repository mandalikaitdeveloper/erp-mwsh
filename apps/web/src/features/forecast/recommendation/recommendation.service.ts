import {
    ResponseRecommendationConfirmEmptySchema,
    ResponseRecommendationRejectSchema,
    ResponseRecommendationReviseSchema,
    ResponseRecommendationSubmitSchema,
    type QueryRecommendationDraftPosDTO,
    type QueryRecommendationHistoryDTO,
    type QueryRecommendationUnitDTO,
    type QueryRecommendationUnitsDTO,
    type RequestRecommendationConfirmEmptyDTO,
    type RequestRecommendationRejectDTO,
    type RequestRecommendationReviseDTO,
    type RequestRecommendationSubmitDTO,
    type RequestRecommendationWorkOrderPriorityDTO,
    type ResponseRecommendationConfirmEmptyDTO,
    type ResponseRecommendationDraftPoListDTO,
    type ResponseRecommendationHistoryListDTO,
    type ResponseRecommendationRejectDTO,
    type ResponseRecommendationReviseDTO,
    type ResponseRecommendationSubmitDTO,
    type ResponseRecommendationUnitDTO,
    type ResponseRecommendationUnitsDTO,
    type ResponseRecommendationWorkOrderPriorityDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { apiFetch } from "@/lib/api";

// Recommendation approval: unit reads, the Priority write, and the four signed actions of forecast/recommendation
// (docs/modules/forecast/recommendation-approval/api.md). The approve lives in purchase/po/recommendation-approval.
const BASE = "/forecast/recommendation";

export const unit = (query: QueryRecommendationUnitDTO): Promise<ResponseRecommendationUnitDTO> =>
    apiFetch<ResponseRecommendationUnitDTO>(`${BASE}/unit`, { searchParams: query });

export const draftPos = (query: QueryRecommendationDraftPosDTO): Promise<ResponseRecommendationDraftPoListDTO> =>
    apiFetch<ResponseRecommendationDraftPoListDTO>(`${BASE}/unit/draft-pos`, { searchParams: query });

export const history = (query: QueryRecommendationHistoryDTO): Promise<ResponseRecommendationHistoryListDTO> =>
    apiFetch<ResponseRecommendationHistoryListDTO>(`${BASE}/unit/history`, { searchParams: query });

/** The Sheet list. `months` goes on the wire as a comma list of `month-year` pairs, for example `1-2027,2-2027`. */
export const units = ({ months, ...query }: QueryRecommendationUnitsDTO): Promise<ResponseRecommendationUnitsDTO> =>
    apiFetch<ResponseRecommendationUnitsDTO>(`${BASE}/units`, {
        searchParams: { months: months.map(({ month, year }) => `${month}-${year}`).join(","), ...query },
    });

// No idempotency key: the row versions guard the Priority write (api.md:77).
export const setWorkOrderPriority = (body: RequestRecommendationWorkOrderPriorityDTO): Promise<ResponseRecommendationWorkOrderPriorityDTO> =>
    apiFetch<ResponseRecommendationWorkOrderPriorityDTO>(`${BASE}/work-orders/priority`, { method: "PATCH", json: body });

// The signed actions (S11): the identity guard and the lost-answer error (FS12); an unreadable answer stays uncertain.
export const submit = (body: RequestRecommendationSubmitDTO, isCurrent?: () => boolean): Promise<ResponseRecommendationSubmitDTO> =>
    apiFetch<unknown>(`${BASE}/submit`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseRecommendationSubmitSchema.parse(response));

export const revise = (body: RequestRecommendationReviseDTO, isCurrent?: () => boolean): Promise<ResponseRecommendationReviseDTO> =>
    apiFetch<unknown>(`${BASE}/revise`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseRecommendationReviseSchema.parse(response));

export const reject = (body: RequestRecommendationRejectDTO, isCurrent?: () => boolean): Promise<ResponseRecommendationRejectDTO> =>
    apiFetch<unknown>(`${BASE}/reject`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseRecommendationRejectSchema.parse(response));

export const confirmEmpty = (body: RequestRecommendationConfirmEmptyDTO, isCurrent?: () => boolean): Promise<ResponseRecommendationConfirmEmptyDTO> =>
    apiFetch<unknown>(`${BASE}/confirm-empty`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponseRecommendationConfirmEmptySchema.parse(response));
