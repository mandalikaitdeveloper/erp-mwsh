import { queryOptions } from "@tanstack/react-query";
import type { QueryPurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates.schema";
import * as candidatesService from "./candidates.service";
import type { PurchaseOrderCategory } from "../po-permissions";

/** Bucket identifiers; also the cache-key discriminator between the three lists. */
export type CandidateBucket = PurchaseOrderCategory;

export const candidatesKeys = {
    all: ["purchase-po-candidates"] as const,
    suppliers: (scope: CandidateBucket, rmSlug: string) => [...candidatesKeys.all, "suppliers", scope, rmSlug] as const,
    bucket: (bucket: CandidateBucket, query: QueryPurchaseRmCandidateDTO) =>
        [...candidatesKeys.all, "bucket", bucket, query] as const,
};

export const candidatesQueries = {
    suppliers: (scope: CandidateBucket, rmSlug: string) =>
        queryOptions({
            queryKey: candidatesKeys.suppliers(scope, rmSlug),
            queryFn: () => candidatesService.listCandidateSuppliers(scope, rmSlug),
        }),
    fragrance: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("FRAGRANCE", query),
            queryFn: () => candidatesService.listFragranceCandidates(query),
        }),
    generalLocal: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("LOCAL", query),
            queryFn: () => candidatesService.listGeneralLocalCandidates(query),
        }),
    generalImport: (query: QueryPurchaseRmCandidateDTO) =>
        queryOptions({
            queryKey: candidatesKeys.bucket("IMPORT", query),
            queryFn: () => candidatesService.listGeneralImportCandidates(query),
        }),
};
