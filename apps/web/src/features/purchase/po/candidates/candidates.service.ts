import { apiFetch, type IdentityGuard } from "@/lib/api";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import {
    QueryPurchaseRmCandidateSchema,
    RequestPurchaseRmCandidateApproveSchema,
    RequestPurchaseRmCandidateBulkApproveSchema,
    ResponsePurchaseRmCandidateBulkApproveSchema,
    type RequestPurchaseRmCandidateBulkApproveDTO,
    type ResponsePurchaseRmCandidateBulkApproveDTO,
    RequestPurchaseRmCandidateCorrectionDeleteSchema,
    RequestPurchaseRmCandidateCorrectionSchema,
    RequestPurchaseRmCandidateDraftActionSchema,
    ResponsePurchaseRmCandidateCorrectionDeleteSchema,
    ResponsePurchaseRmCandidateCorrectionSchema,
    ResponsePurchaseRmCandidateWorkOrderSchema,
    ResponsePurchaseRmSupplierCompareSchema,
    ResponsePurchaseRmCandidateBucketSchema,
    type QueryPurchaseRmCandidateDTO,
    type RequestPurchaseRmCandidateApproveDTO,
    type RequestPurchaseRmCandidateCorrectionDeleteDTO,
    type RequestPurchaseRmCandidateCorrectionDTO,
    type RequestPurchaseRmCandidateDraftActionDTO,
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


const scopePath = categoryPath;

export const listCandidateSuppliers = (
    scope: PurchaseOrderCategoryDTO,
    itemId: string,
): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
    apiFetch<ResponsePurchaseRmSupplierCompareDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(itemId)}/suppliers`)
        .then((response) => ResponsePurchaseRmSupplierCompareSchema.parse(response));

export const addCandidateToDraft = (
    scope: PurchaseOrderCategoryDTO,
    itemId: string,
    body: RequestPurchaseRmCandidateDraftActionDTO,
    isCurrent?: IdentityGuard,
): Promise<ResponsePurchaseOrderDTO> =>
    // A lost answer reaches the outcome layer as `ApiOutcomeUnknownError` (DS-M07, P1-R1-F4).
    apiFetch<ResponsePurchaseOrderDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(itemId)}/add-to-draft`, {
        method: "POST",
        json: RequestPurchaseRmCandidateDraftActionSchema.parse(body),
        isCurrent,
        throwOnUnknownOutcome: true,
    }).then((response) => ResponsePurchaseOrderSchema.parse(response));

export const approveCandidateWorkOrder = (
    scope: PurchaseOrderCategoryDTO,
    itemId: string,
    body: RequestPurchaseRmCandidateApproveDTO,
): Promise<ResponsePurchaseRmCandidateWorkOrderDTO> =>
    apiFetch<ResponsePurchaseRmCandidateWorkOrderDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(itemId)}/work-order/approve`, {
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
    itemId: string,
    body: RequestPurchaseRmCandidateCorrectionDTO,
): Promise<ResponsePurchaseRmCandidateCorrectionDTO> =>
    apiFetch<ResponsePurchaseRmCandidateCorrectionDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(itemId)}/correction`, {
        method: "PUT",
        json: RequestPurchaseRmCandidateCorrectionSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateCorrectionSchema.parse(response));

export const deleteCandidateCorrection = (
    scope: PurchaseOrderCategoryDTO,
    itemId: string,
    body: RequestPurchaseRmCandidateCorrectionDeleteDTO,
): Promise<ResponsePurchaseRmCandidateCorrectionDeleteDTO> =>
    apiFetch<ResponsePurchaseRmCandidateCorrectionDeleteDTO>(`${BASE}/${scopePath(scope)}/${encodeURIComponent(itemId)}/correction`, {
        method: "DELETE",
        json: RequestPurchaseRmCandidateCorrectionDeleteSchema.parse(body),
    }).then((response) => ResponsePurchaseRmCandidateCorrectionDeleteSchema.parse(response));
