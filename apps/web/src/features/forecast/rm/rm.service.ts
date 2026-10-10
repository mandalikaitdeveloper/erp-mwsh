import { RequestForecastRmReportSchema, ResponseForecastRmReportSchema, type RequestForecastRmReportDTO, type ResponseForecastRmReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    ForecastRmWorkOrderQuerySchema,
    QueryForecastRmSchema,
    ResponseForecastRmSchema,
    ResponseForecastRmRunEnqueueSchema,
    ResponseForecastRmRunStatusSchema,
    ResponseForecastRmMutationSchema,
    ResponseForecastRmCountSchema,
    ResponseForecastRmResetSchema,
    ResponseForecastRmWorkOrderSchema,
    ResponseForecastRmWorkOrderListItemSchema,
    QueryForecastRmOpenPoSchema,
    ResponseForecastRmOpenPoSchema,
    type ForecastRmWorkOrderQueryDTO,
    type RequestForecastRmDTO,
    type QueryForecastRmDTO,
    type ResponseForecastRmDTO,
    type ResponseForecastRmRunEnqueueDTO,
    type ResponseForecastRmRunStatusDTO,
    type ResponseForecastRmMutationDTO,
    type ResponseForecastRmCountDTO,
    type ResponseForecastRmResetDTO,
    type ResponseForecastRmWorkOrderDTO,
    type ResponseForecastRmWorkOrderListItemDTO,
    type QueryForecastRmOpenPoDTO,
    type ResponseForecastRmOpenPoDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import {
    RequestRmWorkOrderCorrectionSchema,
    ResponseRmWorkOrderSchema,
    ResponseRmWorkOrderHistorySchema,
    QueryRmWorkOrderHistorySchema,
    RequestRmWorkOrderSaveSchema,
    RequestRmWorkOrderApproveSchema,
    QueryRmWorkOrderResetSchema,
    type RequestRmWorkOrderCorrectionDTO,
    type ResponseRmWorkOrderDTO,
    type ResponseRmWorkOrderHistoryDTO,
    type QueryRmWorkOrderHistoryDTO,
    type RequestRmWorkOrderSaveDTO,
    type RequestRmWorkOrderApproveDTO,
    type QueryRmWorkOrderResetDTO,
} from "@erp/shared/forecast/rm/work-order.schema";

const BASE = "/forecast/rm";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryForecastRmDTO): QueryParams => {
    // List and legacy endpoints omit the display-only PO horizon.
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
        is_others: parsed.is_others,
        group: parsed.group,
        visibility: parsed.visibility,
    };
};

export const list = (params: QueryForecastRmDTO): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>>(BASE, { searchParams: toParams(params) })
        .then((response) => ({ ...response, items: ResponseForecastRmSchema.array().parse(response.items) }));

export const exportCsv = (params: QueryForecastRmDTO): Promise<Blob> => {
    const parsed = QueryForecastRmSchema.parse(params);
    return apiFetchBlob(`${BASE}/export`, {
        searchParams: {
            ...toParams(parsed),
            export_mode: parsed.export_mode,
            export_columns: parsed.export_columns,
            selected_rm_slugs: parsed.selected_rm_slugs,
            ...(parsed.export_mode === "table" ? { po_months: parsed.po_months } : {}),
        },
        headers: { Accept: "text/csv" },
    });
};

export const run = (
    body: Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRmRunEnqueueDTO> =>
    apiFetch<ResponseForecastRmRunEnqueueDTO>(`${BASE}/run`, { method: "POST", json: body })
        .then((response) => ResponseForecastRmRunEnqueueSchema.parse(response));

export const getRunStatus = (jobId: string): Promise<ResponseForecastRmRunStatusDTO> =>
    apiFetch<ResponseForecastRmRunStatusDTO>(`${BASE}/run/${encodeURIComponent(jobId)}`)
        .then((response) => ResponseForecastRmRunStatusSchema.parse(response));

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
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/manual-update`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmMutationSchema.parse(response));

export const upsertSafetyRatio = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/safety-ratio`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmMutationSchema.parse(response));

export const finalize = (
    body: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmCountDTO> =>
    apiFetch<ResponseForecastRmCountDTO>(`${BASE}/finalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmCountSchema.parse(response));

export const unfinalize = (
    body: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmCountDTO> =>
    apiFetch<ResponseForecastRmCountDTO>(`${BASE}/unfinalize`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmCountSchema.parse(response));

export const deleteByPeriod = (
    params: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/period`, { method: "DELETE", searchParams: toParams(params) }).then((response) => ResponseForecastRmResetSchema.parse(response));

export const resetByRm = (
    rm_slug: string,
    params: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/reset/${encodeURIComponent(rm_slug)}`, { method: "DELETE", searchParams: toParams(params) }).then((response) => ResponseForecastRmResetSchema.parse(response));

export const bulkReset = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slugs" | "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmResetSchema.parse(response));

export const upsertTotalNeedHorizon = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "total_need_horizon">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/total-need-horizon`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmMutationSchema.parse(response));

export const upsertSafetyPercentage = (
    body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "safety_percentage">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/safety-percentage`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmMutationSchema.parse(response));

export const saveWorkOrder = (
    body: RequestRmWorkOrderSaveDTO,
): Promise<ResponseForecastRmWorkOrderDTO> =>
    apiFetch<ResponseForecastRmWorkOrderDTO>(`${BASE}/workorder`, {
        method: "PUT",
        json: RequestRmWorkOrderSaveSchema.parse(body),
    }).then((response) => ResponseForecastRmWorkOrderSchema.parse(response));

export const approveWorkOrder = (
    body: RequestRmWorkOrderApproveDTO,
): Promise<ResponseForecastRmWorkOrderDTO> =>
    apiFetch<ResponseForecastRmWorkOrderDTO>(`${BASE}/workorder/approve`, {
        method: "PATCH",
        json: RequestRmWorkOrderApproveSchema.parse(body),
    }).then((response) => ResponseForecastRmWorkOrderSchema.parse(response));

export const resetWorkOrder = (
    rm_slug: string,
    params: QueryRmWorkOrderResetDTO,
): Promise<ResponseForecastRmWorkOrderDTO> =>
    apiFetch<ResponseForecastRmWorkOrderDTO>(`${BASE}/workorder/${encodeURIComponent(rm_slug)}`, {
        method: "DELETE",
        searchParams: QueryRmWorkOrderResetSchema.parse(params),
    }).then((response) => ResponseForecastRmWorkOrderSchema.parse(response));

export const saveCorrection = (
    rm_slug: string,
    body: RequestRmWorkOrderCorrectionDTO,
): Promise<ResponseRmWorkOrderDTO["correction"]> =>
    apiFetch<ResponseRmWorkOrderDTO["correction"]>(`${BASE}/correction/${encodeURIComponent(rm_slug)}`, {
        method: "PUT",
        json: RequestRmWorkOrderCorrectionSchema.parse(body),
    }).then((response) => ResponseRmWorkOrderSchema.shape.correction.parse(response));

export const getWorkOrderHistory = (
    rm_slug: string,
    query: QueryRmWorkOrderHistoryDTO,
): Promise<PaginatedResponse<ResponseRmWorkOrderHistoryDTO, QueryRmWorkOrderHistoryDTO>> => {
    const parsed = QueryRmWorkOrderHistorySchema.parse(query);
    return apiFetch<PaginatedResponse<ResponseRmWorkOrderHistoryDTO, QueryRmWorkOrderHistoryDTO>>(
        `${BASE}/workorder/${encodeURIComponent(rm_slug)}/history`,
        { searchParams: parsed },
    ).then((response) => ({
        ...response,
        items: ResponseRmWorkOrderHistorySchema.array().parse(response.items),
    }));
};

export const listWorkOrders = (
    params: ForecastRmWorkOrderQueryDTO,
): Promise<PaginatedResponse<ResponseForecastRmWorkOrderListItemDTO, ForecastRmWorkOrderQueryDTO>> => {
    const parsed = ForecastRmWorkOrderQuerySchema.parse(params);
    const searchParams: QueryParams = {
        search: parsed.search,
        status: parsed.status,
        coverage: parsed.coverage,
        rm_slug: parsed.rm_slug,
        month: parsed.month,
        year: parsed.year,
        page: parsed.page,
        take: parsed.take,
    };
    return apiFetch<PaginatedResponse<ResponseForecastRmWorkOrderListItemDTO, ForecastRmWorkOrderQueryDTO>>(
        `${BASE}/workorders`,
        { searchParams },
    ).then((response) => ({
        ...response,
        items: ResponseForecastRmWorkOrderListItemSchema.array().parse(response.items),
    }));
};

export const listOpenPo = (
    rm_slug: string,
    params: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> => {
    const parsed = QueryForecastRmOpenPoSchema.parse(params);
    return apiFetch<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>>(
        `${BASE}/${encodeURIComponent(rm_slug)}/open-po`,
        {
            searchParams: {
                month: parsed.month,
                year: parsed.year,
                page: parsed.page,
                take: parsed.take,
            },
        },
    ).then((response) => ({
        ...response,
        items: ResponseForecastRmOpenPoSchema.array().parse(response.items),
    }));
};

export const exportReportCsv = async (body: RequestForecastRmReportDTO): Promise<Blob> =>
    apiFetchBlob(`/forecast/rm/report/csv`, { method: "POST", json: RequestForecastRmReportSchema.parse(body) });

export const report = async (body: RequestForecastRmReportDTO): Promise<ResponseForecastRmReportDTO> =>
    ResponseForecastRmReportSchema.parse(await apiFetch<unknown>(`/forecast/rm/report/print`, { method: "POST", json: RequestForecastRmReportSchema.parse(body) }));
