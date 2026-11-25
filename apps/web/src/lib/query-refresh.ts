import type { QueryClient, QueryKey } from "@tanstack/react-query";

export type QueryRefreshType = "active" | "all";

/**
 * Refetch the exact cached targets and report fresh only when every target updated successfully.
 * Every available target is refetched. A target that is missing or disabled only makes the overall result not fresh.
 * A fetch that is already running is cancelled first, so the refetch always sends a new request: a read that started
 * before the write cannot pass for a read of the state after it.
 */
export async function refetchQueryTargetsFresh(
    queryClient: QueryClient,
    queryKeys: readonly QueryKey[],
    type: QueryRefreshType = "all",
): Promise<boolean> {
    if (queryKeys.length === 0) return true;

    const queriesByKey = queryKeys.map((queryKey) =>
        queryClient.getQueryCache().findAll({ queryKey, exact: true, type }).filter((query) => !query.isDisabled()),
    );
    const complete = queriesByKey.every((queries) => queries.length > 0);
    const availableKeys = queryKeys.filter((_, index) => (queriesByKey[index]?.length ?? 0) > 0);

    await Promise.allSettled(availableKeys.map((queryKey) => queryClient.cancelQueries({ queryKey, exact: true, type })));
    const before = queriesByKey.flat().map((query) => ({
        query,
        dataUpdatedAt: query.state.dataUpdatedAt,
        dataUpdateCount: query.state.dataUpdateCount,
    }));
    // No `throwOnError`: TanStack then attaches a rejection handler to every fetch promise, also to a paused refetch that a
    // later refresh cancels (it would raise an unhandled CancelledError). A failed read shows in the query state below.
    const refreshResults = await Promise.allSettled(
        availableKeys.map((queryKey) => queryClient.refetchQueries({ queryKey, exact: true, type })),
    );
    if (!complete || refreshResults.some((result) => result.status === "rejected")) return false;

    // TanStack timestamps have millisecond precision; the update count proves a new value within one millisecond.
    return before.every(({ query, dataUpdatedAt, dataUpdateCount }) =>
        query.state.status === "success" &&
        query.state.fetchStatus === "idle" &&
        query.state.dataUpdatedAt >= dataUpdatedAt &&
        query.state.dataUpdateCount > dataUpdateCount,
    );
}
