import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/rm-candidates.schema";
import * as rmCandidatesService from "./rm-candidates.service";

export const rmCandidatesKeys = {
    all: ["purchase-po-rm-candidates"] as const,
    list: (query: QueryPurchaseRmCandidateDTO) => [...rmCandidatesKeys.all, "list", query] as const,
    suppliers: (rmSlug: string) => [...rmCandidatesKeys.all, "suppliers", rmSlug] as const,
};

export const rmCandidatesQueries = {
    list: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: rmCandidatesKeys.list(query),
            queryFn: () => rmCandidatesService.listCandidates(query),
        }),
    suppliers: (rmSlug: string) =>
        queryOptions({
            queryKey: rmCandidatesKeys.suppliers(rmSlug),
            queryFn: () => rmCandidatesService.listSuppliers(rmSlug),
        }),
};