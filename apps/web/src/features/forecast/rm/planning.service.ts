import { apiFetch } from "@/lib/api";
import type { RequestRmPlanningDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import {
    QueryForecastRmSchema,
    ResponseForecastRmSchema,
    ResponseForecastRmCountSchema,
    ResponseForecastRmMutationSchema,
    type QueryForecastRmDTO,
    type ResponseForecastRmDTO,
    type ResponseForecastRmCountDTO,
    type ResponseForecastRmMutationDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";

const BASE = "/forecast/rm/planning";

export const setHorizon = (
    body: Required<Pick<RequestRmPlanningDTO, "item_ids" | "total_need_horizon">>,
): Promise<ResponseForecastRmCountDTO> =>
    apiFetch<unknown>(`${BASE}/horizon`, { method: "PATCH", json: body })
        .then((response) => ResponseForecastRmCountSchema.parse(response));

export const saveOverride = (
    body: Required<Pick<RequestRmPlanningDTO, "item_id" | "month" | "year" | "quantity">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<unknown>(`${BASE}/override`, { method: "PUT", json: body })
        .then((response) => ResponseForecastRmMutationSchema.parse(response));

export const resetOverride = (
    item_id: string,
    params: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<unknown>(`${BASE}/override/${encodeURIComponent(item_id)}`, {
        method: "DELETE", searchParams: { month: params.month, year: params.year },
    }).then((response) => ResponseForecastRmMutationSchema.parse(response));

export const setVisibility = (
    body: Required<Pick<RequestRmPlanningDTO, "item_ids" | "month" | "year" | "hidden">>,
): Promise<ResponseForecastRmCountDTO> =>
    apiFetch<unknown>(`${BASE}/visibility`, { method: "PATCH", json: body })
        .then((response) => ResponseForecastRmCountSchema.parse(response));

export const report = (params: QueryForecastRmDTO): Promise<ResponseForecastRmDTO[]> => {
    const { po_months, ...query } = QueryForecastRmSchema.parse(params);
    const searchParams = { ...query, ...(query.export_mode === "table" ? { po_months } : {}) };
    return apiFetch<unknown>(`${BASE}/report`, { searchParams })
        .then((response) => ResponseForecastRmSchema.array().parse(response));
};
