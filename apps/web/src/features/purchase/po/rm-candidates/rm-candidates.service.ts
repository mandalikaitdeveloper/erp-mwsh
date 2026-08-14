import { apiFetch } from "@/lib/api";
import {
    QueryPurchaseRmCandidateSchema,
    ResponsePurchaseRmCandidateSchema,
    ResponsePurchaseRmSupplierCompareSchema,
    type QueryPurchaseRmCandidateDTO,
    type ResponsePurchaseRmCandidateDTO,
    type ResponsePurchaseRmSupplierCompareDTO,
} from "@erp/shared/purchase/po/rm-candidates.schema";

const BASE = "/purchase/po/rm-candidates";

export const listCandidates = (
    query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateDTO[]> => {
    const { month, year } = QueryPurchaseRmCandidateSchema.parse(query);
    return apiFetch<ResponsePurchaseRmCandidateDTO[]>(BASE, {
        searchParams: { month, year },
    }).then((response) => ResponsePurchaseRmCandidateSchema.array().parse(response));
};

export const listSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
    apiFetch<ResponsePurchaseRmSupplierCompareDTO>(`${BASE}/${encodeURIComponent(rmSlug)}/suppliers`)
        .then((response) => ResponsePurchaseRmSupplierCompareSchema.parse(response));