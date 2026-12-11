import { createFileRoute } from "@tanstack/react-router";
import { startInfiniteQuery } from "@/lib/loader-prefetch";
import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";
import { TrackingListPending, TrackingRouteError } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseTrackingListSearch, trackingHistoryQuery, trackingProductionQuery, withRawSearch } from "@/features/purchase/tracking/tracking-search";

export const Route = createFileRoute("/(application)/purchase/tracking/")({
    validateSearch: parseTrackingListSearch,
    loaderDeps: ({ search }) => ({ search }),
    // The key carries the authorization scope; a row cached for another identity is never read here. The loader starts
    // the first page of the tab and returns at once (FD05, L501): the list shows its own skeleton and error. A request
    // validates the scope again when it is sent. The list uses the search text exactly as written in the URL, as the
    // table state hook does.
    loader: ({ context, deps, location }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        const search = withRawSearch(deps.search, location.searchStr);
        const current = () => trackingAuthScopeFromStore(context.store);
        if (search.tab === "history") startInfiniteQuery(context.queryClient, trackingQueries.historyFeed(scope, trackingHistoryQuery(search), current));
        else startInfiniteQuery(context.queryClient, trackingQueries.productionFeed(scope, trackingProductionQuery(search), current));
    },
    pendingComponent: TrackingListPending,
    errorComponent: TrackingRouteError,
    component: TrackingList,
});
