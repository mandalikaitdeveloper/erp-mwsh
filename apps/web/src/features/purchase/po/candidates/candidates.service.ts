import { apiFetch } from "@/lib/api";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import {
    QueryPurchaseRmCandidateSchema,
    RequestPurchaseRmCandidateDraftActionSchema,
    ResponsePurchaseRmSupplierCompareSchema,
    ResponsePurchaseRmCandidateBucketSchema,
    type QueryPurchaseRmCandidateDTO,
    type RequestPurchaseRmCandidateDraftActionDTO,
    type ResponsePurchaseRmCandidateBucketDTO,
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
