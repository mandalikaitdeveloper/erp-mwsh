import type { QueryClient, QueryKey } from "@tanstack/react-query";

export type QueryRefreshType = "active" | "all";

/** Refetch exact cached targets and report fresh only when every target updated successfully. */
export async function refetchQueryTargetsFresh(
    queryClient: QueryClient,
    queryKeys: readonly QueryKey[],
    type: QueryRefreshType = "all",
): Promise<boolean> {
    if (queryKeys.length === 0) return true;

    const queriesByKey = queryKeys.map((queryKey) =>
        queryClient.getQueryCache().findAll({ queryKey, exact: true, type }).filter((query) => !query.isDisabled()),
    );
    if (queriesByKey.some((queries) => queries.length === 0)) return false;

    const before = queriesByKey.flat().map((query) => ({
        query,
        dataUpdatedAt: query.state.dataUpdatedAt,
        dataUpdateCount: query.state.dataUpdateCount,
    }));
    const refreshResults = await Promise.allSettled(
        queryKeys.map((queryKey) =>
            queryClient.refetchQueries({ queryKey, exact: true, type }, { throwOnError: true }),
        ),
    );
    if (refreshResults.some((result) => result.status === "rejected")) return false;

    // TanStack timestamps have millisecond precision; the update count proves a new value within one millisecond.
    return before.every(({ query, dataUpdatedAt, dataUpdateCount }) =>
        query.state.status === "success" &&
        query.state.fetchStatus === "idle" &&
        query.state.dataUpdatedAt >= dataUpdatedAt &&
        query.state.dataUpdateCount > dataUpdateCount,
    );
}
