import { useQueries } from "@tanstack/react-query";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { poQueries } from "@/features/purchase/po/po.queries";
import { usePurchaseOrderQuery } from "@/features/purchase/po/use.po";

/** The rows of the picker list (ui.md U13: the existing list read, 25 per page, server search). */
export const MERGE_PICKER_PAGE_SIZE = 25;

export interface MergeDraftsRead {
    /** The `DRAFT` rows of the URL, in URL order. Their `version` is the `expected_version` of the merge. */
    drafts: ResponsePurchaseOrderDTO[];
    /** Slugs of the URL that the read does not return, or that are no draft (ui.md → List state in the URL). */
    missingCount: number;
    isLoading: boolean;
    /** A failed read other than a missing draft. The page shows it through the route `errorComponent`. */
    error: Error | null;
}

/** The details of the slugs of the URL. They share the cache key of the main draft detail that the page frame reads. */
export function useMergeDrafts(slugs: readonly string[]): MergeDraftsRead {
    const results = useQueries({ queries: slugs.map((slug) => poQueries.detail(slug)) });
    const drafts: ResponsePurchaseOrderDTO[] = [];
    let missingCount = 0;
    let error: Error | null = null;
    for (const result of results) {
        if (result.data !== undefined) {
            if (result.data.status === "DRAFT") drafts.push(result.data);
            else missingCount += 1;
        } else if (result.error instanceof ApiClientError && result.error.status === 404) missingCount += 1;
        else if (result.error !== null) error = result.error;
    }
    return { drafts, missingCount, isLoading: results.some((result) => result.isPending), error };
}

/** The drafts of one supplier that the picker offers (ui.md U13). The list read fixes `tab` and the supplier. */
export function useMergeDraftCandidates({ supplierSlug, search }: { supplierSlug: string; search: string }) {
    const { data, isLoading, isError, refetch } = usePurchaseOrderQuery({
        tab: "draft",
        supplier_slug: supplierSlug,
        take: MERGE_PICKER_PAGE_SIZE,
        ...(search.trim() === "" ? {} : { search: search.trim() }),
    });
    return { candidates: data, isLoading, isError, refetch };
}
