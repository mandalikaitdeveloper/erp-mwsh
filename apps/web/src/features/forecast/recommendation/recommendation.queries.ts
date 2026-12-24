import { infiniteQueryOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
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

// No feature staleTime: the reads keep the default of the query client (ui.md:470-476 sets none).
export const recommendationQueries = {
    unit: (query: QueryRecommendationUnitDTO) =>
        queryOptions({ queryKey: recommendationKeys.unit(query), queryFn: () => recommendationService.unit(query) }),
    draftPos: (query: QueryRecommendationDraftPosDTO) =>
        queryOptions({ queryKey: recommendationKeys.draftPos(query), queryFn: () => recommendationService.draftPos(query) }),
    history: (query: QueryRecommendationHistoryDTO) =>
        queryOptions({ queryKey: recommendationKeys.history(query), queryFn: () => recommendationService.history(query) }),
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
        }),
};

/**
 * Refreshes every Recommendation read (the unit with its stage, blockers, fingerprint, and totals; the Draft POs; the
 * history; the Sheet list with its counts) and the Kandidat WO totals. Each writer that changes what a unit shows
 * calls it after a successful mutation (T19, BR14b, BR22, BR24).
 */
export async function invalidateRecommendationQueries(queryClient: QueryClient): Promise<void> {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: recommendationKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
    ]);
}
