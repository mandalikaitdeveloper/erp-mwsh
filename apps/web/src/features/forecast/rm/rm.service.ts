import { RequestForecastRmPrintReportSchema, RequestForecastRmReportSchema, ResponseForecastRmPrintReportSchema, type RequestForecastRmReportDTO, type ResponseForecastRmPrintReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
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
    ResponseRmModelHistorySchema,
    type ResponseRmModelHistoryDTO,
} from "@erp/shared/forecast/rm/rm-model-history.schema";
import {
    ResponseRmWorkOrderHistorySchema,
    QueryRmWorkOrderHistorySchema,
    RequestRmWorkOrderSaveSchema,
    QueryRmWorkOrderResetSchema,
    type ResponseRmWorkOrderHistoryDTO,
    type QueryRmWorkOrderHistoryDTO,
    type RequestRmWorkOrderSaveDTO,
    type QueryRmWorkOrderResetDTO,
} from "@erp/shared/forecast/rm/work-order.schema";

import {
    RequestPurchaseRmCandidateApproveSchema,
    RequestPurchaseRmCandidateCorrectionDeleteSchema,
    RequestPurchaseRmCandidateCorrectionSchema,
    ResponsePurchaseRmCandidateCorrectionDeleteSchema,
    ResponsePurchaseRmCandidateCorrectionSchema,
    ResponsePurchaseRmCandidateWorkOrderSchema,
    type RequestPurchaseRmCandidateApproveDTO,
    type RequestPurchaseRmCandidateCorrectionDeleteDTO,
    type RequestPurchaseRmCandidateCorrectionDTO,
    type ResponsePurchaseRmCandidateCorrectionDeleteDTO,
    type ResponsePurchaseRmCandidateCorrectionDTO,
    type ResponsePurchaseRmCandidateWorkOrderDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";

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
        work_order_review: parsed.work_order_review,
        priority: parsed.priority,
        category_slugs: parsed.category_slugs,
        ...(parsed.temporary_view ? { temporary_view: true } : {}),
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
            selected_item_ids: parsed.selected_item_ids,
            ...(parsed.export_mode === "table" ? { po_months: parsed.po_months } : {}),
        },
        headers: { Accept: "text/csv" },
    });
};

export const run = (
    body: Pick<RequestForecastRmDTO, "item_id" | "horizon" | "model_used"> &
        Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRmRunEnqueueDTO> =>
    apiFetch<ResponseForecastRmRunEnqueueDTO>(`${BASE}/run`, { method: "POST", json: body })
        .then((response) => ResponseForecastRmRunEnqueueSchema.parse(response));

export const getRunStatus = (jobId: string): Promise<ResponseForecastRmRunStatusDTO> =>
    apiFetch<ResponseForecastRmRunStatusDTO>(`${BASE}/run/${encodeURIComponent(jobId)}`)
        .then((response) => ResponseForecastRmRunStatusSchema.parse(response));

export const manualUpdate = (
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year">> &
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
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year" | "add_ss_ratio">>,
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
    item_id: string,
    params: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/reset/${encodeURIComponent(item_id)}`, { method: "DELETE", searchParams: toParams(params) }).then((response) => ResponseForecastRmResetSchema.parse(response));

export const bulkReset = (
    body: Required<Pick<RequestForecastRmDTO, "item_ids" | "month" | "year">>,
): Promise<ResponseForecastRmResetDTO> =>
    apiFetch<ResponseForecastRmResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmResetSchema.parse(response));

export const upsertTotalNeedHorizon = (
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "total_need_horizon">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/total-need-horizon`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmMutationSchema.parse(response));

export const upsertSafetyPercentage = (
    body: Required<Pick<RequestForecastRmDTO, "item_id" | "safety_percentage">>,
): Promise<ResponseForecastRmMutationDTO> =>
    apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/safety-percentage`, { method: "PATCH", json: body }).then((response) => ResponseForecastRmMutationSchema.parse(response));

export const saveWorkOrder = (
    body: RequestRmWorkOrderSaveDTO,
): Promise<ResponseForecastRmWorkOrderDTO> =>
    apiFetch<ResponseForecastRmWorkOrderDTO>(`${BASE}/workorder`, {
        method: "PUT",
        json: RequestRmWorkOrderSaveSchema.parse(body),
    }).then((response) => ResponseForecastRmWorkOrderSchema.parse(response));

export const resetWorkOrder = (
    item_id: string,
    params: QueryRmWorkOrderResetDTO,
): Promise<ResponseForecastRmWorkOrderDTO> =>
    apiFetch<ResponseForecastRmWorkOrderDTO>(`${BASE}/workorder/${encodeURIComponent(item_id)}`, {
        method: "DELETE",
        searchParams: QueryRmWorkOrderResetSchema.parse(params),
    }).then((response) => ResponseForecastRmWorkOrderSchema.parse(response));

/** Approves a DRAFT Work Order of an item from the Recommendation table (BR21). */
export const approveItemWorkOrder = (
    item_id: string,
    body: RequestPurchaseRmCandidateApproveDTO,
): Promise<ResponsePurchaseRmCandidateWorkOrderDTO> =>
    apiFetch<ResponsePurchaseRmCandidateWorkOrderDTO>(`${BASE}/workorder/${encodeURIComponent(item_id)}/approve`, {
        method: "POST",
        json: RequestPurchaseRmCandidateApproveSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateWorkOrderSchema.parse(response));

export const saveItemCorrection = (
    item_id: string,
    body: RequestPurchaseRmCandidateCorrectionDTO,
): Promise<ResponsePurchaseRmCandidateCorrectionDTO> =>
    apiFetch<ResponsePurchaseRmCandidateCorrectionDTO>(`${BASE}/workorder/${encodeURIComponent(item_id)}/correction`, {
        method: "PUT",
        json: RequestPurchaseRmCandidateCorrectionSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateCorrectionSchema.parse(response));

export const deleteItemCorrection = (
    item_id: string,
    body: RequestPurchaseRmCandidateCorrectionDeleteDTO,
): Promise<ResponsePurchaseRmCandidateCorrectionDeleteDTO> =>
    apiFetch<ResponsePurchaseRmCandidateCorrectionDeleteDTO>(`${BASE}/workorder/${encodeURIComponent(item_id)}/correction`, {
        method: "DELETE",
        json: RequestPurchaseRmCandidateCorrectionDeleteSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateCorrectionDeleteSchema.parse(response));

export const getWorkOrderHistory = (
    item_id: string,
    query: QueryRmWorkOrderHistoryDTO,
): Promise<PaginatedResponse<ResponseRmWorkOrderHistoryDTO, QueryRmWorkOrderHistoryDTO>> => {
    const parsed = QueryRmWorkOrderHistorySchema.parse(query);
    return apiFetch<PaginatedResponse<ResponseRmWorkOrderHistoryDTO, QueryRmWorkOrderHistoryDTO>>(
        `${BASE}/workorder/${encodeURIComponent(item_id)}/history`,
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
        item_id: parsed.item_id,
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
    item_id: string,
    params: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> => {
    const parsed = QueryForecastRmOpenPoSchema.parse(params);
    return apiFetch<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>>(
        `${BASE}/${encodeURIComponent(item_id)}/open-po`,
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

export const report = async (body: RequestForecastRmReportDTO): Promise<ResponseForecastRmPrintReportDTO> => {
    const request = !body.query?.is_others && body.columns?.includes("name")
        ? { ...body, columns: [...body.columns, "model_used" as const] }
        : body;
    return ResponseForecastRmPrintReportSchema.parse(await apiFetch<unknown>(`/forecast/rm/report/print`, {
        method: "POST",
        json: RequestForecastRmPrintReportSchema.parse(request),
    }));
};

export const getModelHistory = (item_id: string): Promise<ResponseRmModelHistoryDTO> =>
    apiFetch<ResponseRmModelHistoryDTO>(`${BASE}/${encodeURIComponent(item_id)}/model-history`).then((response) =>
        ResponseRmModelHistorySchema.parse(response),
    );
