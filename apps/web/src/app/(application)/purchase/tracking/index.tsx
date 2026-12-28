import { createFileRoute, redirect, stripSearchParams } from "@tanstack/react-router";
import { startInfiniteQuery } from "@/lib/loader-prefetch";
import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";
import { TrackingListPending, TrackingRouteError } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingCategoryRedirect } from "@/features/purchase/tracking/tracking-access";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseTrackingListSearch, trackingHistoryQuery, trackingOpenQuery, trackingProductionQuery, withRawSearch } from "@/features/purchase/tracking/tracking-search";

export const Route = createFileRoute("/(application)/purchase/tracking/")({
    validateSearch: parseTrackingListSearch,
    // The lists are infinite: strip a stale `page` and `take` (old links, the PO links) from the URL (FD04). The keys left the search type, so the key list is cast.
    search: { middlewares: [stripSearchParams(["page", "take"] as never)] },
    // One category at a time, like the PO list: a URL without a readable category gets the first readable one, so the
    // loader prefetch and the list read the same feed key.
    beforeLoad: ({ context, search }) => {
        const category = trackingCategoryRedirect(context.store, search.category);
        if (category !== null) throw redirect({ to: "/purchase/tracking", search: { ...search, category }, replace: true });
    },
    loaderDeps: ({ search }) => ({ search }),
    // The key carries the authorization scope; a row cached for another identity is never read here. The loader starts
    // the first page of the tab and returns at once (FD05, L502): the list shows its own skeleton and error. A request
    // validates the scope again when it is sent. The list uses the search text exactly as written in the URL, as the
    // table state hook does.
    loader: ({ context, deps, location }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        const search = withRawSearch(deps.search, location.searchStr);
        const current = () => trackingAuthScopeFromStore(context.store);
        // The tab `PO Terbuka` is the default tab (PU4 AC30): a URL without a tab reads the open feed.
        if (search.tab === "history") startInfiniteQuery(context.queryClient, trackingQueries.historyFeed(scope, trackingHistoryQuery(search), current));
        else if (search.tab === "production") startInfiniteQuery(context.queryClient, trackingQueries.productionFeed(scope, trackingProductionQuery(search), current));
        else startInfiniteQuery(context.queryClient, trackingQueries.openFeed(scope, trackingOpenQuery(search), current));
    },
    pendingComponent: TrackingListPending,
    errorComponent: TrackingRouteError,
    component: TrackingList,
});
