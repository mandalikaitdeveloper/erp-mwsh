import { queryOptions } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import * as candidatesService from "./candidates.service";

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
        [...candidatesKeys.all, "list", category, query] as const,
    suppliers: (category: PurchaseOrderCategoryDTO, itemId: string) => [...candidatesKeys.all, "suppliers", category, itemId] as const,
};

export const candidatesQueries = {
    list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.list(category, query),
            queryFn: () => candidatesService.listCandidateByCategory(category, query),
        }),
    suppliers: (category: PurchaseOrderCategoryDTO, itemId: string) =>
        queryOptions({
            queryKey: candidatesKeys.suppliers(category, itemId),
            queryFn: () => candidatesService.listCandidateSuppliers(category, itemId),
        }),
};
