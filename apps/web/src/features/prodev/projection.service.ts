import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryProdevProjectionDTO,
    RequestProdevProjectionDTO,
    RequestUpdateProdevProjectionDTO,
    ResponseProdevBomDTO,
    ResponseProdevProjectionDeleteDTO,
    ResponseProdevProjectionDTO,
    ResponseProdevSalesDTO,
} from "@erp/shared/prodev/projection.schema";
import type {
    RequestProdevForecastAdjustDTO,
    RequestProdevRunDTO,
    ResponseProdevForecastDTO,
    ResponseProdevRunDTO,
} from "@erp/shared/prodev/forecast.schema";
import type {
    QueryProdevRecommendationDTO,
    RequestProdevCorrectionsDTO,
    ResponseProdevCorrectionsDTO,
    ResponseProdevRecommendationDTO,
} from "@erp/shared/prodev/recommendation.schema";
import type {
    RequestProdevWorkOrderDiscardDTO,
    RequestProdevWorkOrderUpsertDTO,
    ResponseProdevWorkOrderDiscardDTO,
    ResponseProdevWorkOrderUpsertDTO,
} from "@erp/shared/prodev/work-order.schema";
import type { ResponseProdevFinishDTO } from "@erp/shared/prodev/finish.schema";

const BASE = "/prodev/projections";

export const list = (
    params: QueryProdevProjectionDTO,
): Promise<PaginatedResponse<ResponseProdevProjectionDTO, QueryProdevProjectionDTO>> =>
    apiFetch<PaginatedResponse<ResponseProdevProjectionDTO, QueryProdevProjectionDTO>>(BASE, { searchParams: params });

export const detail = (id: string): Promise<ResponseProdevProjectionDTO> =>
    apiFetch<ResponseProdevProjectionDTO>(`${BASE}/${id}`);

export const create = (body: RequestProdevProjectionDTO): Promise<ResponseProdevProjectionDTO> =>
    apiFetch<ResponseProdevProjectionDTO>(BASE, { method: "POST", json: body });

export const update = (id: string, body: RequestUpdateProdevProjectionDTO): Promise<ResponseProdevProjectionDTO> =>
    apiFetch<ResponseProdevProjectionDTO>(`${BASE}/${id}`, { method: "PUT", json: body });

export const remove = (id: string): Promise<ResponseProdevProjectionDeleteDTO> =>
    apiFetch<ResponseProdevProjectionDeleteDTO>(`${BASE}/${id}`, { method: "DELETE" });

export const sales = (id: string): Promise<ResponseProdevSalesDTO> =>
    apiFetch<ResponseProdevSalesDTO>(`${BASE}/${id}/sales`);

export const bom = (id: string): Promise<ResponseProdevBomDTO> => apiFetch<ResponseProdevBomDTO>(`${BASE}/${id}/bom`);

export const run = (id: string, body: RequestProdevRunDTO): Promise<ResponseProdevRunDTO> =>
    apiFetch<ResponseProdevRunDTO>(`${BASE}/${id}/run`, { method: "POST", json: body });

export const forecast = (id: string): Promise<ResponseProdevForecastDTO> =>
    apiFetch<ResponseProdevForecastDTO>(`${BASE}/${id}/forecast`);

export const adjustForecast = (id: string, body: RequestProdevForecastAdjustDTO): Promise<ResponseProdevForecastDTO> =>
    apiFetch<ResponseProdevForecastDTO>(`${BASE}/${id}/forecast`, { method: "PATCH", json: body });

export const recommendation = (
    id: string,
    params: QueryProdevRecommendationDTO,
): Promise<PaginatedResponse<ResponseProdevRecommendationDTO, QueryProdevRecommendationDTO>> =>
    apiFetch<PaginatedResponse<ResponseProdevRecommendationDTO, QueryProdevRecommendationDTO>>(
        `${BASE}/${id}/recommendation`,
        { searchParams: params },
    );

export const saveCorrections = (id: string, body: RequestProdevCorrectionsDTO): Promise<ResponseProdevCorrectionsDTO> =>
    apiFetch<ResponseProdevCorrectionsDTO>(`${BASE}/${id}/recommendation/corrections`, { method: "PUT", json: body });

export const upsertWorkOrders = (
    id: string,
    body: RequestProdevWorkOrderUpsertDTO,
): Promise<ResponseProdevWorkOrderUpsertDTO> =>
    apiFetch<ResponseProdevWorkOrderUpsertDTO>(`${BASE}/${id}/work-orders`, { method: "POST", json: body });

export const discardWorkOrders = (
    id: string,
    body: RequestProdevWorkOrderDiscardDTO,
): Promise<ResponseProdevWorkOrderDiscardDTO> =>
    apiFetch<ResponseProdevWorkOrderDiscardDTO>(`${BASE}/${id}/work-orders`, { method: "DELETE", json: body });

export const finish = (id: string): Promise<ResponseProdevFinishDTO> =>
    apiFetch<ResponseProdevFinishDTO>(`${BASE}/${id}/finish`, { method: "POST" });
