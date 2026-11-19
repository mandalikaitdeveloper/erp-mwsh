import { apiFetch } from "@/lib/api";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import {
    QueryPurchaseReadyWorkOrderSchema,
    QueryPurchaseRmCandidateSchema,
    RequestPurchaseRmCandidateApproveSchema,
    RequestPurchaseRmCandidateBulkApproveSchema,
    ResponsePurchaseRmCandidateBulkApproveSchema,
    type RequestPurchaseRmCandidateBulkApproveDTO,
    type ResponsePurchaseRmCandidateBulkApproveDTO,
    RequestPurchaseRmCandidateCorrectionDeleteSchema,
    RequestPurchaseRmCandidateCorrectionSchema,
    RequestPurchaseRmCandidateDraftActionSchema,
    ResponsePurchaseReadyWorkOrderListSchema,
    ResponsePurchaseRmCandidateCorrectionDeleteSchema,
    ResponsePurchaseRmCandidateCorrectionSchema,
    ResponsePurchaseRmCandidateWorkOrderSchema,
    ResponsePurchaseRmSupplierCompareSchema,
    ResponsePurchaseRmCandidateBucketSchema,
    type QueryPurchaseReadyWorkOrderDTO,
    type QueryPurchaseRmCandidateDTO,
    type RequestPurchaseRmCandidateApproveDTO,
    type RequestPurchaseRmCandidateCorrectionDeleteDTO,
    type RequestPurchaseRmCandidateCorrectionDTO,
    type RequestPurchaseRmCandidateDraftActionDTO,
    type ResponsePurchaseReadyWorkOrderListDTO,
    type ResponsePurchaseRmCandidateBucketDTO,
    type ResponsePurchaseRmCandidateCorrectionDeleteDTO,
    type ResponsePurchaseRmCandidateCorrectionDTO,
    type ResponsePurchaseRmCandidateWorkOrderDTO,
    type ResponsePurchaseRmSupplierCompareDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import {
    ResponsePurchaseOrderSchema,
    type ResponsePurchaseOrderDTO,
} from "@erp/shared/purchase/po/po.schema";

const BASE = "/purchase/po/candidates";

const categoryPath = (category: PurchaseOrderCategoryDTO): string =>
    category === "FRAGRANCE" ? "fragrance" : `general/${category.toLowerCase()}`;

export const listCandidateByCategory = (
    category: PurchaseOrderCategoryDTO,
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const parsed = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/${categoryPath(category)}`, {
        searchParams: parsed,
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

/** Approved WOs with remaining quantity, paged on the server and scoped to the viewer's categories before counting. */
export const listReadyWorkOrders = (
    query: QueryPurchaseReadyWorkOrderDTO,
): Promise<ResponsePurchaseReadyWorkOrderListDTO> => {
    const parsed = QueryPurchaseReadyWorkOrderSchema.parse(query);
    return apiFetch<ResponsePurchaseReadyWorkOrderListDTO>(`${BASE}/ready`, { searchParams: parsed })
        .then((response) => ResponsePurchaseReadyWorkOrderListSchema.parse(response));
};

const scopePath = categoryPath;

export const listCandidateSuppliers = (
    scope: PurchaseOrderCategoryDTO,
    rmSlug: string,
): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
    apiFetch<ResponsePurchaseRmSupplierCompareDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(rmSlug)}/suppliers`)
        .then((response) => ResponsePurchaseRmSupplierCompareSchema.parse(response));

export const addCandidateToDraft = (
    scope: PurchaseOrderCategoryDTO,
    rmSlug: string,
    body: RequestPurchaseRmCandidateDraftActionDTO,
): Promise<ResponsePurchaseOrderDTO> =>
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(rmSlug)}/add-to-draft`, {
        method: "POST",
        json: RequestPurchaseRmCandidateDraftActionSchema.parse(body),
    }).then((response) => ResponsePurchaseOrderSchema.parse(response));

export const approveCandidateWorkOrder = (
    scope: PurchaseOrderCategoryDTO,
    rmSlug: string,
    body: RequestPurchaseRmCandidateApproveDTO,
): Promise<ResponsePurchaseRmCandidateWorkOrderDTO> =>
    apiFetch<ResponsePurchaseRmCandidateWorkOrderDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(rmSlug)}/work-order/approve`, {
        method: "POST",
        json: RequestPurchaseRmCandidateApproveSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateWorkOrderSchema.parse(response));

export const approveCandidateWorkOrderBulk = (
    scope: PurchaseOrderCategoryDTO,
    body: RequestPurchaseRmCandidateBulkApproveDTO,
): Promise<ResponsePurchaseRmCandidateBulkApproveDTO> =>
    apiFetch<ResponsePurchaseRmCandidateBulkApproveDTO>(`${BASE}/${scopePath(scope)}/work-order/approve-bulk`, {
        method: "POST",
        json: RequestPurchaseRmCandidateBulkApproveSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateBulkApproveSchema.parse(response));

export const saveCandidateCorrection = (
    scope: PurchaseOrderCategoryDTO,
    rmSlug: string,
    body: RequestPurchaseRmCandidateCorrectionDTO,
): Promise<ResponsePurchaseRmCandidateCorrectionDTO> =>
    apiFetch<ResponsePurchaseRmCandidateCorrectionDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(rmSlug)}/correction`, {
        method: "PUT",
        json: RequestPurchaseRmCandidateCorrectionSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateCorrectionSchema.parse(response));

export const deleteCandidateCorrection = (
    scope: PurchaseOrderCategoryDTO,
    rmSlug: string,
    body: RequestPurchaseRmCandidateCorrectionDeleteDTO,
): Promise<ResponsePurchaseRmCandidateCorrectionDeleteDTO> =>
    apiFetch<ResponsePurchaseRmCandidateCorrectionDeleteDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(rmSlug)}/correction`, {
        method: "DELETE",
        json: RequestPurchaseRmCandidateCorrectionDeleteSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateCorrectionDeleteSchema.parse(response));
