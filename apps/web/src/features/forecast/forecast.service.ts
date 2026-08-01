import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryForecastSchema,
    type RequestForecastDTO,
    type QueryForecastDTO,
    type ResponseForecastDTO,
    type ResponseForecastRunEnqueueDTO,
    type ResponseForecastRunStatusDTO,
    type ResponseForecastMutationDTO,
    type ResponseForecastCountDTO,
    type ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";
import { type RequestForecastSettingDTO, type ResponseForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";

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
    body: Pick<RequestForecastDTO, "fg_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRunEnqueueDTO> =>
    apiFetch<ResponseForecastRunEnqueueDTO>(`${BASE}/run`, { method: "POST", json: body });

export const getRunStatus = (jobId: string): Promise<ResponseForecastRunStatusDTO> =>
    apiFetch<ResponseForecastRunStatusDTO>(`${BASE}/run/${encodeURIComponent(jobId)}`);

export const manualUpdate = (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year">> &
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
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year" | "add_ss_ratio">>,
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
    fg_slug: string,
    params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/reset/${encodeURIComponent(fg_slug)}`, { method: "DELETE", searchParams: toParams(params) });

export const bulkReset = (
    body: Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body });

export const getSetting = (): Promise<ResponseForecastSettingDTO> =>
    apiFetch<ResponseForecastSettingDTO>(`${BASE}/settings`);

export const updateSetting = (body: RequestForecastSettingDTO): Promise<ResponseForecastSettingDTO> =>
    apiFetch<ResponseForecastSettingDTO>(`${BASE}/settings`, { method: "PUT", json: body });
