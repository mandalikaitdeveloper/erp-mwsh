import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryForecastRmSchema,
    type RequestForecastRmDTO,
    type QueryForecastRmDTO,
    type ResponseForecastRmDTO,
    type ResponseForecastRmRunEnqueueDTO,
    type ResponseForecastRmRunStatusDTO,
    type ResponseForecastRmMutationDTO,
    type ResponseForecastRmCountDTO,
    type ResponseForecastRmResetDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";

const BASE = "/forecast/rm";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryForecastRmDTO): QueryParams => {
    const parsed = QueryForecastRmSchema.parse(query);
    return {
        search: parsed.search,
        status: parsed.status,
        sortBy: parsed.sortBy,
        sortOrder: parsed.sortOrder,
        page: parsed.page,
        take: parsed.take,
        horizon: parsed.horizon,
        start_month: parsed.start_month,
        start_year: parsed.start_year,
        month: parsed.month,
        year: parsed.year,
        recipe_sales_months: parsed.recipe_sales_months,
        recipe_horizon_months: parsed.recipe_horizon_months,
    };
};

export const list = (params: QueryForecastRmDTO): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>>(BASE, { searchParams: toParams(params) });

export const run = (
    body: Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRmRunEnqueueDTO> =>
    apiFetch<ResponseForecastRmRunEnqueueDTO>(`${BASE}/run`, { method: "POST", json: body });

export const getRunStatus = (jobId: string): Promise<ResponseForecastRmRunStatusDTO> =>
    apiFetch<ResponseForecastRmRunStatusDTO>(`${BASE}/run/${encodeURIComponent(jobId)}`);

export const manualUpdate = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
        (
            | {
                  final_forecast: NonNullable<RequestForecastRmDTO["final_forecast"]>;
                  additional_ratio?: never;
              }
            | {
                  final_forecast?: never;
                  additional_ratio: NonNullable<RequestForecastRmDTO["additional_ratio"]>;
              }
        ),
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/manual-update`, { method: "PATCH", json: body });

export const upsertSafetyRatio = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/safety-ratio`, { method: "PATCH", json: body });

export const finalize = (
    body: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmCountDTO> =>
    apiFetch<ResponseForecastRmCountDTO>(`${BASE}/finalize`, { method: "PATCH", json: body });

export const deleteByPeriod = (
    params: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/period`, { method: "DELETE", searchParams: toParams(params) });

export const resetByRm = (
    rm_slug: string,
    params: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/reset/${encodeURIComponent(rm_slug)}`, { method: "DELETE", searchParams: toParams(params) });

export const bulkReset = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slugs" | "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body });