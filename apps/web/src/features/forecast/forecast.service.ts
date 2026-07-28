import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryForecastSchema,
    type RequestForecastDTO,
    type QueryForecastDTO,
    type ResponseForecastDTO,
    type ResponseForecastRunDTO,
    type ResponseForecastMutationDTO,
    type ResponseForecastCountDTO,
    type ResponseForecastResetDTO,
    type RequestForecastSettingDTO,
    type ResponseForecastSettingDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryForecastDTO): QueryParams => {
    const parsed = QueryForecastSchema.parse(query);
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
    };
};

export const list = (params: QueryForecastDTO): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>>(BASE, { searchParams: toParams(params) });

export const run = (
    body: Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRunDTO> =>
    apiFetch<ResponseForecastRunDTO>(`${BASE}/run`, { method: "POST", json: body });

export const manualUpdate = (
    body: Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
        (
            | {
                  final_forecast: NonNullable<RequestForecastDTO["final_forecast"]>;
                  additional_ratio?: never;
              }
            | {
                  final_forecast?: never;
                  additional_ratio: NonNullable<RequestForecastDTO["additional_ratio"]>;
              }
        ),
): Promise<ResponseForecastMutationDTO> =>
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/manual-update`, { method: "PATCH", json: body });

export const upsertSafetyRatio = (
    body: Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">>,
): Promise<ResponseForecastMutationDTO> =>
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/safety-ratio`, { method: "PATCH", json: body });

export const finalize = (
    body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
    apiFetch<ResponseForecastCountDTO>(`${BASE}/finalize`, { method: "PATCH", json: body });

export const deleteByPeriod = (
    params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/period`, { method: "DELETE", searchParams: toParams(params) });

export const resetByFg = (
    fg_id: string,
    params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/reset/${fg_id}`, { method: "DELETE", searchParams: toParams(params) });

export const bulkReset = (
    body: Required<Pick<RequestForecastDTO, "fg_ids" | "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body });

export const getSetting = (): Promise<ResponseForecastSettingDTO> =>
    apiFetch<ResponseForecastSettingDTO>(`${BASE}/settings`);

export const updateSetting = (body: RequestForecastSettingDTO): Promise<ResponseForecastSettingDTO> =>
    apiFetch<ResponseForecastSettingDTO>(`${BASE}/settings`, { method: "PUT", json: body });
