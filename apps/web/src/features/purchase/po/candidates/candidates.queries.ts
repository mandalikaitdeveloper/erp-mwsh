import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates.schema";
import * as candidatesService from "./candidates.service";

/** Bucket identifiers; also the cache-key discriminator between the three lists. */
export type CandidateBucket = "fragrance" | "general-local" | "general-import";

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    list: (query: QueryPurchaseRmCandidateDTO) => [...candidatesKeys.all, "list", query] as const,
    suppliers: (rmSlug: string) => [...candidatesKeys.all, "suppliers", rmSlug] as const,
    fragranceSuppliers: (rmSlug: string) => [...candidatesKeys.all, "fragrance-suppliers", rmSlug] as const,
    bucket: (bucket: CandidateBucket, query: QueryPurchaseRmCandidateDTO) =>
        [...candidatesKeys.all, "bucket", bucket, query] as const,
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
    fragranceSuppliers: (rmSlug: string) =>
        queryOptions({
            queryKey: candidatesKeys.fragranceSuppliers(rmSlug),
            queryFn: () => candidatesService.listFragranceSuppliers(rmSlug),
        }),
    fragrance: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("fragrance", query),
            queryFn: () => candidatesService.listFragranceCandidates(query),
        }),
    generalLocal: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("general-local", query),
            queryFn: () => candidatesService.listGeneralLocalCandidates(query),
        }),
    generalImport: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("general-import", query),
            queryFn: () => candidatesService.listGeneralImportCandidates(query),
        }),
};
