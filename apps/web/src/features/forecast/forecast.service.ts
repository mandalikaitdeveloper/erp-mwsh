import { RequestForecastOthersReportSchema, ResponseForecastOthersReportSchema, type RequestForecastOthersReportDTO, type ResponseForecastOthersReportDTO } from "@erp/shared/forecast/forecast.schema";
import { RequestForecastPrintReportSchema, RequestForecastReportSchema, ResponseForecastPrintReportSchema, type RequestForecastReportDTO, type ResponseForecastPrintReportDTO } from "@erp/shared/forecast/forecast.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    QueryForecastSchema,
    ResponseForecastListSchema,
    type ResponseForecastListDTO,
    ResponseForecastRunEnqueueSchema,
    ResponseForecastRunStatusSchema,
    ResponseForecastMutationSchema,
    ResponseForecastCountSchema,
    ResponseForecastResetSchema,
    type RequestForecastDTO,
    type QueryForecastDTO,
    type ResponseForecastRunEnqueueDTO,
    type ResponseForecastRunStatusDTO,
    type ResponseForecastMutationDTO,
    type ResponseForecastCountDTO,
    type ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryForecastDTO, exportRequest = false): QueryParams => {
    const parsed = QueryForecastSchema.parse(query);
    return {
        search: parsed.search,
        status: parsed.status,
        category_slug: parsed.category_slug,
        size: parsed.size,
        gender: parsed.gender,
        sortBy: parsed.sortBy,
        sortOrder: parsed.sortOrder,
        page: parsed.page,
        take: parsed.take,
        horizon: parsed.horizon,
        start_month: parsed.start_month,
        start_year: parsed.start_year,
        month: parsed.month,
        year: parsed.year,
        is_others: parsed.is_others,
        export_columns: parsed.export_columns,
        ...(exportRequest && parsed.export_mode !== undefined ? { export_mode: parsed.export_mode } : {}),
    };
};

export const list = (params: QueryForecastDTO): Promise<ResponseForecastListDTO> =>
    apiFetch<ResponseForecastListDTO>(BASE, { searchParams: toParams(params) })
        .then((response) => ResponseForecastListSchema.parse(response));

export const exportCsv = (params: QueryForecastDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, { searchParams: toParams(params, true), headers: { Accept: "text/csv" } });

export const run = (
    body: Pick<RequestForecastDTO, "fg_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRunEnqueueDTO> =>
    apiFetch<ResponseForecastRunEnqueueDTO>(`${BASE}/run`, { method: "POST", json: body })
        .then((response) => ResponseForecastRunEnqueueSchema.parse(response));

export const getRunStatus = (jobId: string): Promise<ResponseForecastRunStatusDTO> =>
    apiFetch<ResponseForecastRunStatusDTO>(`${BASE}/run/${encodeURIComponent(jobId)}`)
        .then((response) => ResponseForecastRunStatusSchema.parse(response));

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
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/manual-update`, { method: "PATCH", json: body }).then((response) => ResponseForecastMutationSchema.parse(response));

export const upsertSafetyRatio = (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "month" | "year" | "add_ss_ratio">>,
): Promise<ResponseForecastMutationDTO> =>
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/safety-ratio`, { method: "PATCH", json: body }).then((response) => ResponseForecastMutationSchema.parse(response));

export const finalize = (
    body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
    apiFetch<ResponseForecastCountDTO>(`${BASE}/finalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastCountSchema.parse(response));

export const finalizeOthers = (
    body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
    apiFetch<ResponseForecastCountDTO>(`${BASE}/others/finalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastCountSchema.parse(response));

export const unfinalize = (
    body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
    apiFetch<ResponseForecastCountDTO>(`${BASE}/unfinalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastCountSchema.parse(response));

export const unfinalizeOthers = (
    body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
    apiFetch<ResponseForecastCountDTO>(`${BASE}/others/unfinalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastCountSchema.parse(response));

export const updateOthersSafetyPercentage = (
    body: Required<Pick<RequestForecastDTO, "fg_slug" | "safety_percentage">>,
): Promise<ResponseForecastMutationDTO> =>
    apiFetch<ResponseForecastMutationDTO>(`${BASE}/others/safety-percentage`, { method: "PATCH", json: body }).then((response) => ResponseForecastMutationSchema.parse(response));

export const deleteByPeriod = (
    params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/period`, { method: "DELETE", searchParams: toParams(params) }).then((response) => ResponseForecastResetSchema.parse(response));

export const resetByFg = (
    fg_slug: string,
    params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/reset/${encodeURIComponent(fg_slug)}`, { method: "DELETE", searchParams: toParams(params) }).then((response) => ResponseForecastResetSchema.parse(response));

export const bulkReset = (
    body: Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body }).then((response) => ResponseForecastResetSchema.parse(response));

export const bulkResetOthers = (
    body: Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
    apiFetch<ResponseForecastResetDTO>(`${BASE}/others/bulk-reset`, { method: "PATCH", json: body }).then((response) => ResponseForecastResetSchema.parse(response));

export const exportReportCsv = async (body: RequestForecastReportDTO): Promise<Blob> =>
    apiFetchBlob(`/forecast/report/csv`, { method: "POST", json: RequestForecastReportSchema.parse(body) });

export const report = async (body: RequestForecastReportDTO): Promise<ResponseForecastPrintReportDTO> => {
    const request = !body.query?.is_others && body.columns?.includes("fg_name")
        ? { ...body, columns: [...body.columns, "model_used" as const] }
        : body;
    return ResponseForecastPrintReportSchema.parse(await apiFetch<unknown>(`/forecast/report/print`, {
        method: "POST",
        json: RequestForecastPrintReportSchema.parse(request),
    }));
};

export const exportOthersReportCsv = async (body: RequestForecastOthersReportDTO): Promise<Blob> =>
    apiFetchBlob(`/forecast/others/report/csv`, { method: "POST", json: RequestForecastOthersReportSchema.parse(body) });

export const othersReport = async (body: RequestForecastOthersReportDTO): Promise<ResponseForecastOthersReportDTO> =>
    ResponseForecastOthersReportSchema.parse(await apiFetch<unknown>(`/forecast/others/report/print`, { method: "POST", json: RequestForecastOthersReportSchema.parse(body) }));
