import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { QueryPurchaseReadyWorkOrderDTO, QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import * as candidatesService from "./candidates.service";

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
        [...candidatesKeys.all, "list", category, query] as const,
    suppliers: (category: PurchaseOrderCategoryDTO, rmSlug: string) => [...candidatesKeys.all, "suppliers", category, rmSlug] as const,
    ready: (query: QueryPurchaseReadyWorkOrderDTO) => [...candidatesKeys.all, "ready", query] as const,
};

export const candidatesQueries = {
    list: (category: PurchaseOrderCategoryDTO, query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.list(category, query),
            queryFn: () => candidatesService.listCandidateByCategory(category, query),
        }),
    // The previous page stays on screen while the next one loads, so paging does not flash the empty state.
    ready: (query: QueryPurchaseReadyWorkOrderDTO) =>
        queryOptions({
            queryKey: candidatesKeys.ready(query),
            queryFn: () => candidatesService.listReadyWorkOrders(query),
            placeholderData: keepPreviousData,
        }),
    suppliers: (category: PurchaseOrderCategoryDTO, rmSlug: string) =>
        queryOptions({
            queryKey: candidatesKeys.suppliers(category, rmSlug),
            queryFn: () => candidatesService.listCandidateSuppliers(category, rmSlug),
        }),
};
