import { createFileRoute } from "@tanstack/react-router";
import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";
import { TrackingListPending, TrackingRouteError } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TRACKING_REVALIDATE, isTrackingWithheld, loadTrackingRoute, trackingListSubject, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseTrackingSearch, withRawSearch } from "@/features/purchase/tracking/tracking-search";

export const Route = createFileRoute("/(application)/purchase/tracking/")({
    validateSearch: parseTrackingSearch,
    loaderDeps: ({ search }) => ({ search }),
    // The key carries the authorization scope; a row cached for another identity is never read here. The loader waits
    // for the query and returns nothing, so the router holds no copy of a PO. A request validates the scope again when
    // it is sent. The list uses the search text exactly as written in the URL, as the table state hook does.
    loader: async ({ context, deps, location, cause }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        const options = trackingQueries.list(scope, withRawSearch(deps.search, location.searchStr), () => trackingAuthScopeFromStore(context.store));
        await loadTrackingRoute(
            context.queryClient,
            options.queryKey,
            () => context.queryClient.query({ ...options, ...TRACKING_REVALIDATE }),
            () => isTrackingWithheld(context.queryClient, scope, trackingListSubject),
            cause === "stay",
        );
    },
    pendingComponent: TrackingListPending,
    errorComponent: TrackingRouteError,
    component: TrackingList,
});
