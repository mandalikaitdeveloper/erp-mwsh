import { createFileRoute, redirect, stripSearchParams } from "@tanstack/react-router";
import { startInfiniteQuery } from "@/lib/loader-prefetch";
import { TrackingListPending, TrackingRouteError } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TrackingDeliveryPage } from "@/features/purchase/tracking/components/tracking-layout";
import { requireTrackingAccess, trackingCategoryRedirect } from "@/features/purchase/tracking/tracking-access";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseDeliverySearch, trackingDeliveryQuery, withRawSearch } from "@/features/purchase/tracking/tracking-search";

// PO Delivery reads tracking data: the guard is the one of the tracking URLs (tracking read plus a category read).
// The API enforces the same grants on every request.
export const Route = createFileRoute("/(application)/purchase/delivery/")({
    // One category at a time, like the PO list: a URL without a readable category gets the first readable one, so the
    // loader prefetch and the list read the same feed key.
    beforeLoad: ({ context, search }) => {
        requireTrackingAccess(context.store);
        const category = trackingCategoryRedirect(context.store, search.category);
        if (category !== null) throw redirect({ to: "/purchase/delivery", search: { ...search, category }, replace: true });
    },
    validateSearch: parseDeliverySearch,
    // The list is infinite: strip a stale `page` and `take` (old links) from the URL (FD04). The keys left the search type, so the key list is cast.
    search: { middlewares: [stripSearchParams(["page", "take"] as never)] },
    loaderDeps: ({ search }) => ({ search }),
    // The loader starts the first page and returns at once (FD05, L501): the list shows its own skeleton and error.
    loader: ({ context, deps, location }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        const query = trackingDeliveryQuery(withRawSearch(deps.search, location.searchStr));
        startInfiniteQuery(context.queryClient, trackingQueries.deliveryFeed(scope, query, () => trackingAuthScopeFromStore(context.store)));
    },
    pendingComponent: TrackingListPending,
    errorComponent: TrackingRouteError,
    component: TrackingDeliveryPage,
});
