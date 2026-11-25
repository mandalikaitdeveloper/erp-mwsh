import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";

export type QueryRefreshType = "active" | "all";

// The newest refresh that started a fetch for a query. A refresh that was replaced by a later one (it cancelled the
// fetch of the first) must not count the fetch of its replacement as its own.
const startedFetches = new WeakMap<QueryClient, Map<string, number>>();
let fetchCounter = 0;

function startFetch(queryClient: QueryClient, query: Query): { token: number; settled: Promise<boolean> } {
    const perClient = startedFetches.get(queryClient) ?? new Map<string, number>();
    startedFetches.set(queryClient, perClient);
    const token = ++fetchCounter;
    perClient.set(query.queryHash, token);
    // The result of this very fetch, with a rejection handler from the start: a paused fetch that a later refresh
    // cancels never raises an unhandled CancelledError.
    const fetching = query.fetch().then(
        () => true,
        () => false,
    );
    // A fetch that waits for the network (offline) is not awaited: like `refetchQueries`, the refresh ends and the
    // target counts as not fresh. The handler above stays on the fetch, so its later cancellation raises nothing.
    const settled = query.state.fetchStatus === "paused" ? Promise.resolve(false) : fetching;
    return { token, settled };
}

/**
 * Refetch the exact cached targets and report fresh only when every target's own fetch settled successfully.
 * Every available target is refetched. A target that is missing or disabled only makes the overall result not fresh.
 * A fetch that is already running is cancelled first, so the refetch always sends a new request: a read that started
 * before the write cannot pass for a read of the state after it. A target whose fetch was replaced by a later refresh
 * does not count: only the fetch this refresh started counts for it.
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
    const queries = [...new Set(queriesByKey.flat())];

    await Promise.allSettled(queries.map((query) => queryClient.cancelQueries({ queryKey: query.queryKey, exact: true, type })));
    const before = queries.map((query) => ({ query, dataUpdateCount: query.state.dataUpdateCount }));
    const started = before.map(({ query }) => startFetch(queryClient, query));
    const results = await Promise.all(started.map((fetch) => fetch.settled));

    const current = startedFetches.get(queryClient);
    return complete && before.every(({ query, dataUpdateCount }, index) =>
        results[index] === true &&
        current?.get(query.queryHash) === started[index]?.token &&
        query.state.status === "success" &&
        query.state.fetchStatus === "idle" &&
        query.state.dataUpdateCount > dataUpdateCount,
    );
}
