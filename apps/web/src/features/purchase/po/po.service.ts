import { apiFetch } from "@/lib/api";
import { z } from "zod";
import type { PaginatedResponse } from "@erp/shared";
import {
    QueryPurchaseOrderSchema,
    ResponsePurchaseOrderDeleteSchema,
    ResponsePurchaseOrderListRowSchema,
    ResponsePurchaseOrderOpenByRmSchema,
    ResponsePurchaseOrderSchema,
    type QueryPurchaseOrderDTO,
    type RequestPurchaseOrderDTO,
    type ResponsePurchaseOrderDTO,
    type ResponsePurchaseOrderOpenByRmDTO,
} from "@erp/shared/purchase/po/po.schema";

export type ResponsePurchaseOrderListRowDTO = z.infer<typeof ResponsePurchaseOrderListRowSchema>;
export type ResponsePurchaseOrderDeleteDTO = z.infer<typeof ResponsePurchaseOrderDeleteSchema>;

const BASE = "/purchase/po";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (query: QueryPurchaseOrderDTO): QueryParams => {
    const parsed = QueryPurchaseOrderSchema.parse(query);
    return {
        search: parsed.search,
        status: parsed.status,
        supplier_slug: parsed.supplier_slug,
        rm_slug: parsed.rm_slug,
        po_month: parsed.po_month,
        po_year: parsed.po_year,
        open_only: parsed.open_only,
        page: parsed.page,
        take: parsed.take,
        sort_by: parsed.sort_by,
        sort_order: parsed.sort_order,
    };
};

export const list = (
    query: QueryPurchaseOrderDTO,
): Promise<PaginatedResponse<ResponsePurchaseOrderListRowDTO, QueryPurchaseOrderDTO>> =>
    apiFetch<PaginatedResponse<ResponsePurchaseOrderListRowDTO, QueryPurchaseOrderDTO>>(BASE, {
        searchParams: toParams(query),
    }).then((response) => ({
        ...response,
        items: ResponsePurchaseOrderListRowSchema.array().parse(response.items),
    }));

export const detail = (slug: string): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}`)
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const openByRm = (rmSlug: string): Promise<ResponsePurchaseOrderOpenByRmDTO> =>
    apiFetch<ResponsePurchaseOrderOpenByRmDTO>(`${BASE}/open/by-rm/${encodeURIComponent(rmSlug)}`)
        .then((response) => ResponsePurchaseOrderOpenByRmSchema.parse(response));

export const createDraft = (body: RequestPurchaseOrderDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(BASE, { method: "POST", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const replaceDraft = (slug: string, body: RequestPurchaseOrderDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}`, { method: "PUT", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const deleteDraft = (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>,
): Promise<ResponsePurchaseOrderDeleteDTO> =>
    apiFetch<ResponsePurchaseOrderDeleteDTO>(`${BASE}/${encodeURIComponent(slug)}`, { method: "DELETE", json: body })
        .then((response) => ResponsePurchaseOrderDeleteSchema.parse(response));

export const orderPurchaseOrder = (
    slug: string,
    body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">>,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/order`, { method: "PATCH", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const amendPurchaseOrder = (slug: string, body: RequestPurchaseOrderDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/amend`, { method: "PATCH", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));

export const cancelPurchaseOrder = (slug: string, body: RequestPurchaseOrderDTO): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${encodeURIComponent(slug)}/cancel`, { method: "PATCH", json: body })
        .then((response) => ResponsePurchaseOrderSchema.parse(response));