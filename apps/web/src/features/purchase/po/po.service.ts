import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryPurchaseOrderLineSchema,
    QueryPurchaseOrderSchema,
    ResponsePurchaseOrderLineSchema,
    ResponsePurchaseOrderSchema,
    type QueryPurchaseOrderDTO,
    type QueryPurchaseOrderLineDTO,
    type RequestPurchaseOrderDTO,
    type RequestPurchaseOrderPaymentTermPayDTO,
    type RequestPurchaseOrderPaymentTermUnpayDTO,
    type ResponsePurchaseOrderDTO,
    type ResponsePurchaseOrderLineDTO,
} from "@erp/shared/purchase/po/po.schema";
import type {
    RequestPurchaseOrderApproveDTO,
    RequestPurchaseOrderCorrectionDTO,
    ResponsePurchaseOrderApprovalPreviewDTO,
    RequestPurchaseOrderSubmitDTO,
} from "@erp/shared/purchase/approval/approval.schema";
import { ResponsePurchaseOrderApprovalPreviewSchema } from "@erp/shared/purchase/approval/approval.schema";

const BASE = "/purchase/po";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryPurchaseOrderDTO): QueryParams => {
    const parsed = QueryPurchaseOrderSchema.parse(query);
    return {
        search: parsed.search,
        scope: parsed.scope,
        ...(parsed.status === undefined ? {} : { status: parsed.status }),
        category: parsed.category,
        supplier_slug: parsed.supplier_slug,
        rm_slug: parsed.rm_slug,
        po_month: parsed.po_month,
        po_year: parsed.po_year,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
        payment_status: parsed.payment_status,
    };
};

export const list = (
    query: QueryPurchaseOrderDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>>(BASE, {
        searchParams: toParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderSchema.array().parse(response.items),
    }));

const toLineParams = (query: QueryPurchaseOrderLineDTO): QueryParams => {
    const parsed = QueryPurchaseOrderLineSchema.parse(query);
    return {
        search: parsed.search,
        status: parsed.status,
        category: parsed.category,
        supplier_slug: parsed.supplier_slug,
        rm_slug: parsed.rm_slug,
        po_month: parsed.po_month,
        po_year: parsed.po_year,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
        payment_status: parsed.payment_status,
    };
};

export const listLines = (
    query: QueryPurchaseOrderLineDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderLineDTO, QueryPurchaseOrderLineDTO>>(`${BASE}/lines`, {
        searchParams: toLineParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderLineSchema.array().parse(response.items),
    }));

import { QueryPurchaseOrderApprovalSchema, type QueryPurchaseOrderApprovalDTO } from "@erp/shared/purchase/po/po.schema";

const toApprovalParams = (query: QueryPurchaseOrderApprovalDTO): QueryParams => {
    const parsed = QueryPurchaseOrderApprovalSchema.parse(query);
    return {
        search: parsed.search,
        category: parsed.category,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
    };
};

export const listApprovals = (
    query: QueryPurchaseOrderApprovalDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderApprovalDTO>>(`${BASE}/approvals`, {
        searchParams: toApprovalParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderSchema.array().parse(response.items),
    }));

export const detail = (slug: string): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}`)
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const createDraft = (body: RequestPurchaseOrderDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(BASE, { method: "POST", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const replaceDraft = (slug: string, body: RequestPurchaseOrderDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}`, { method: "PUT", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const updateDraftFinancials = (
    slug: string,
    body: Pick<RequestPurchaseOrderDTO, "expected_version" | "charges" | "payment_terms">,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/financials`, { method: "PATCH", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const deleteDraft = (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>,
): Promise<{ deleted_slug: string; matched_version: number }> =>
    apiFetch<{ deleted_slug: string; matched_version: number }>(`${BASE}/${encodeURIComponent(slug)}`, { method: "DELETE", json: body });

export const submitPurchaseOrder = (
    slug: string,
    body: RequestPurchaseOrderSubmitDTO,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/submit`, { method: "POST", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const approvePurchaseOrder = (slug: string, body: RequestPurchaseOrderApproveDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/approve`, { method: "POST", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const getPurchaseOrderApprovalPreview = (slug: string): Promise<ResponsePurchaseOrderApprovalPreviewDTO> =>
    apiFetch<ResponsePurchaseOrderApprovalPreviewDTO>(`${BASE}/${encodeURIComponent(slug)}/approval-preview`, { method: "GET" })
        .then((response) => ResponsePurchaseOrderApprovalPreviewSchema.parse(response));

export const requestPurchaseOrderCorrection = (slug: string, body: RequestPurchaseOrderCorrectionDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/request-correction`, { method: "POST", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const amendPurchaseOrder = (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason">> &
        Pick<RequestPurchaseOrderDTO, "expected_delivery_date" | "payment_terms">,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/amend`, { method: "PATCH", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const cancelPurchaseOrder = (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version" | "reason" | "cancellations">>,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/cancel`, { method: "PATCH", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const payPurchaseOrderPaymentTerm = (
    slug: string,
    termSlug: string,
    body: RequestPurchaseOrderPaymentTermPayDTO,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(
        `${BASE}/${encodeURIComponent(slug)}/payment-terms/${encodeURIComponent(termSlug)}/pay`,
        { method: "PATCH", json: body },
    ).then((response) => ResponsePurchaseOrderSchema.parse(response));

export const unpayPurchaseOrderPaymentTerm = (
    slug: string,
    termSlug: string,
    body: RequestPurchaseOrderPaymentTermUnpayDTO,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(
        `${BASE}/${encodeURIComponent(slug)}/payment-terms/${encodeURIComponent(termSlug)}/unpay`,
        { method: "PATCH", json: body },
    ).then((response) => ResponsePurchaseOrderSchema.parse(response));
