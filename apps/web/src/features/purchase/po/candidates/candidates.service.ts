import { apiFetch } from "@/lib/api";
import {
    QueryPurchaseRmCandidateSchema,
    ResponsePurchaseRmCandidateSchema,
    type QueryPurchaseRmCandidateDTO,
    type ResponsePurchaseRmCandidateDTO,
} from "@erp/shared/purchase/po/candidates.schema";
import {
    ResponsePurchaseRmSupplierCompareSchema,
    type ResponsePurchaseRmSupplierCompareDTO,
} from "@erp/shared/purchase/po/suppliers.schema";
import {
    ResponsePurchaseRmCandidateBucketSchema,
    type ResponsePurchaseRmCandidateBucketDTO,
} from "@erp/shared/purchase/po/candidates/bucket.schema";

const BASE = "/purchase/po/candidates";

export const listCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateDTO[]>(BASE, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateSchema.array().parse(response));
};

export const listFragranceCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/fragrance`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listGeneralLocalCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/general/local`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listGeneralImportCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateBucketDTO[]>(`${BASE}/general/import`, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateBucketSchema.array().parse(response));
};

export const listSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
    apiFetch<ResponsePurchaseRmSupplierCompareDTO>(`${BASE}/${encodeURIComponent(rmSlug)}/suppliers`)
        .then((response) => ResponsePurchaseRmSupplierCompareSchema.parse(response));
