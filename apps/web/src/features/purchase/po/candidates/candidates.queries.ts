import { queryOptions } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import * as candidatesService from "./candidates.service";

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
        [...candidatesKeys.all, "list", category, query] as const,
    suppliers: (category: PurchaseOrderCategoryDTO, rmSlug: string) => [...candidatesKeys.all, "suppliers", category, rmSlug] as const,
};

export const candidatesQueries = {
    list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.list(category, query),
            queryFn: () => candidatesService.listCandidateByCategory(category, query),
        }),
    suppliers: (category: PurchaseOrderCategoryDTO, rmSlug: string) =>
        queryOptions({
            queryKey: candidatesKeys.suppliers(category, rmSlug),
            queryFn: () => candidatesService.listCandidateSuppliers(category, rmSlug),
        }),
};
