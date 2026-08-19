import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates.schema";
import * as candidatesService from "./candidates.service";

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    list: (query: QueryPurchaseRmCandidateDTO) => [...candidatesKeys.all, "list", query] as const,
    suppliers: (rmSlug: string) => [...candidatesKeys.all, "suppliers", rmSlug] as const,
};

export const candidatesQueries = {
    list: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.list(query),
            queryFn: () => candidatesService.listCandidates(query),
        }),
    suppliers: (rmSlug: string) =>
        queryOptions({
            queryKey: candidatesKeys.suppliers(rmSlug),
            queryFn: () => candidatesService.listSuppliers(rmSlug),
        }),
};