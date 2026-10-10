import { apiFetch } from "@/lib/api";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import {
    QueryPurchaseRmCandidateSchema,
    RequestPurchaseRmCandidateApproveSchema,
    RequestPurchaseRmCandidateCorrectionSchema,
    RequestPurchaseRmCandidateDraftActionSchema,
    ResponsePurchaseRmCandidateCorrectionSchema,
    ResponsePurchaseRmCandidateWorkOrderSchema,
    ResponsePurchaseRmSupplierCompareSchema,
    ResponsePurchaseRmCandidateBucketSchema,
    type QueryPurchaseRmCandidateDTO,
    type RequestPurchaseRmCandidateApproveDTO,
    type RequestPurchaseRmCandidateCorrectionDTO,
    type RequestPurchaseRmCandidateDraftActionDTO,
    type ResponsePurchaseRmCandidateBucketDTO,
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

export const saveCandidateCorrection = (
    scope: PurchaseOrderCategoryDTO,
    rmSlug: string,
    body: RequestPurchaseRmCandidateCorrectionDTO,
): Promise<ResponsePurchaseRmCandidateCorrectionDTO> =>
    apiFetch<ResponsePurchaseRmCandidateCorrectionDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(rmSlug)}/correction`, {
        method: "PUT",
        json: RequestPurchaseRmCandidateCorrectionSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateCorrectionSchema.parse(response));
