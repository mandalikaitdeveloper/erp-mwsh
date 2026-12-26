import { infiniteQueryOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { recommendationApprovalKeys } from "@/features/purchase/po/recommendation-approval/recommendation-approval.queries";
import type {
    QueryRecommendationDraftPosDTO,
    QueryRecommendationHistoryDTO,
    QueryRecommendationUnitDTO,
    QueryRecommendationUnitsDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import * as recommendationService from "./recommendation.service";

export const RECOMMENDATION_KEY = "forecast.recommendation";

/** The Sheet "Persetujuan Bulan" appends 50 units a page (ui.md → List loading mode, A26). */
export const RECOMMENDATION_UNITS_PAGE_SIZE = 50;

/** The Sheet query without the page window: the tab (`filter`) and the months split the key. */
export type RecommendationUnitsSheetQuery = Omit<QueryRecommendationUnitsDTO, "cursor" | "limit">;

export const recommendationKeys = {
    all: [RECOMMENDATION_KEY] as const,
    unit: (query: QueryRecommendationUnitDTO) => [...recommendationKeys.all, "unit", query] as const,
    draftPos: (query: QueryRecommendationDraftPosDTO) => [...recommendationKeys.all, "draft-pos", query] as const,
    history: (query: QueryRecommendationHistoryDTO) => [...recommendationKeys.all, "history", query] as const,
    units: (query: RecommendationUnitsSheetQuery) => [...recommendationKeys.all, "units", query] as const,
};

// staleTime 0 and refetchOnWindowFocus on every read: each mount and each return to the window reads fresh data. The app
// default is staleTime 15 minutes and no refetch on focus (lib/query.ts), so both are set here. A writer outside this
// feature (an import whose job ends after the user left the wizard) then never leaves a stale unit on screen (S2-R2-F1,
// S2-R3-F2). The hooks pass these options whole to useQuery.
export const recommendationQueries = {
    unit: (query: QueryRecommendationUnitDTO) =>
        queryOptions({ queryKey: recommendationKeys.unit(query), queryFn: () => recommendationService.unit(query), staleTime: 0, refetchOnWindowFocus: true }),
    draftPos: (query: QueryRecommendationDraftPosDTO) =>
        queryOptions({ queryKey: recommendationKeys.draftPos(query), queryFn: () => recommendationService.draftPos(query), staleTime: 0, refetchOnWindowFocus: true }),
    history: (query: QueryRecommendationHistoryDTO) =>
        queryOptions({ queryKey: recommendationKeys.history(query), queryFn: () => recommendationService.history(query), staleTime: 0, refetchOnWindowFocus: true }),
    // Keyset pages: the server filters per tab before the limit and returns `next_cursor` (null at the end).
    units: (query: RecommendationUnitsSheetQuery) =>
        infiniteQueryOptions({
            queryKey: recommendationKeys.units(query),
            initialPageParam: null as string | null,
            queryFn: ({ pageParam }) => recommendationService.units({
                ...query,
                ...(pageParam === null ? {} : { cursor: pageParam }),
                limit: RECOMMENDATION_UNITS_PAGE_SIZE,
            }),
            getNextPageParam: (lastPage) => lastPage.next_cursor,
            staleTime: 0,
            refetchOnWindowFocus: true,
        }),
};

/**
 * Refreshes every Recommendation read (the unit with its stage, blockers, fingerprint, and totals; the Draft POs; the
 * history; the Sheet list with its counts) and the Setujui preview, which classifies the units by the same data. Use it
 * alone in a writer whose existing list already refreshes the Kandidat WO root: each writer keeps its existing calls
 * with their keys and options, and no writer invalidates one key twice (T19, T20, BR14b, BR22, BR24).
 */
export async function invalidateRecommendationReads(queryClient: QueryClient): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: recommendationKeys.all, type: "all" }),
        refreshApprovePreview(queryClient),
    ]);
}

/**
 * Cancels a preview request that started before the commit, then marks the previews stale. While the cache holds no data,
 * TanStack Query reuses a running request, so the invalidation alone would show the old response (S1-R2-F2). The cancel
 * reverts the state: the old response never fills the cache. Only an active preview is read again: an inactive preview is
 * a POST, and its next open reads again (staleTime 0).
 */
function refreshApprovePreview(queryClient: QueryClient): Promise<void> {
    const filters = { queryKey: recommendationApprovalKeys.all };
    void queryClient.cancelQueries(filters);
    return queryClient.invalidateQueries(filters);
}

/**
 * The Recommendation reads and the Kandidat WO totals. A writer whose existing list has no Kandidat WO call uses this
 * one; a writer that already refreshes the Kandidat WO root uses `invalidateRecommendationReads` (T19).
 */
export async function invalidateRecommendationQueries(queryClient: QueryClient): Promise<void> {
    await Promise.all([
        invalidateRecommendationReads(queryClient),
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
    ]);
}
