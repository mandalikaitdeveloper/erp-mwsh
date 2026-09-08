import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryPurchaseOrderSchema,
    ResponsePurchaseOrderSchema,
    type QueryPurchaseOrderDTO,
    type QueryPurchaseOrderSupplierOptionDTO,
    type RequestPurchaseOrderDTO,
    type RequestPurchaseOrderPaymentTermPayDTO,
    type ResponsePurchaseOrderDTO,
    ResponsePurchaseOrderSupplierOptionSchema,
    type ResponsePurchaseOrderSupplierOptionDTO,
} from "@erp/shared/purchase/po/po.schema";
import {
    ResponsePurchaseOrderOpenByRmSchema,
    type ResponsePurchaseOrderOpenByRmDTO,
} from "@erp/shared/purchase/po/open-by-rm.schema";
import {
    QueryPurchaseOrderOpenLinesSchema,
    ResponsePurchaseOrderOpenLineSchema,
    type QueryPurchaseOrderOpenLinesDTO,
    type ResponsePurchaseOrderOpenLineDTO,
} from "@erp/shared/purchase/po/open-lines.schema";

const BASE = "/purchase/po";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryPurchaseOrderDTO): QueryParams => {
    const parsed = QueryPurchaseOrderSchema.parse(query);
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

export const list = (
    query: QueryPurchaseOrderDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderDTO, QueryPurchaseOrderDTO>>(BASE, {
        searchParams: toParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderSchema.array().parse(response.items),
    }));

export const listSupplierOptions = (
    query: QueryPurchaseOrderSupplierOptionDTO,
): Promise<ResponsePurchaseOrderSupplierOptionDTO[]> =>
    apiFetch<ResponsePurchaseOrderSupplierOptionDTO[]>(`${BASE}/supplier-options`, {
        searchParams: query,
    }).then((response) => ResponsePurchaseOrderSupplierOptionSchema.array().parse(response));

export const detail = (slug: string): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}`)
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const openByRm = (rmSlug: string): Promise<ResponsePurchaseOrderOpenByRmDTO> =>
    apiFetch<ResponsePurchaseOrderOpenByRmDTO>(`${BASE}/open/by-rm/${encodeURIComponent(rmSlug)}`)
        .then((response) => ResponsePurchaseOrderOpenByRmSchema.parse(response));

const toOpenLineParams = (query: QueryPurchaseOrderOpenLinesDTO): QueryParams => {
    const parsed = QueryPurchaseOrderOpenLinesSchema.parse(query);
    return {
        category: parsed.category,
        search: parsed.search,
        supplier_slug: parsed.supplier_slug,
        po_month: parsed.po_month,
        po_year: parsed.po_year,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
    };
};

export const listOpenLines = (
    query: QueryPurchaseOrderOpenLinesDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderOpenLineDTO, QueryPurchaseOrderOpenLinesDTO>>(`${BASE}/open-lines`, {
        searchParams: toOpenLineParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderOpenLineSchema.array().parse(response.items),
    }));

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

export const orderPurchaseOrder = (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/order`, { method: "PATCH", json: body })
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
