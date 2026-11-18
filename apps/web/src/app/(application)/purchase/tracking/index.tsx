import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TRACKING_REVALIDATE, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseTrackingSearch } from "@/features/purchase/tracking/tracking-search";

function TrackingListPage() {
    const search = Route.useSearch();
    const navigate = useNavigate({ from: "/purchase/tracking/" });
    return <TrackingList search={search} onSearchChange={(next) => { void navigate({ search: next }); }} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/")({
    validateSearch: parseTrackingSearch,
    loaderDeps: ({ search }) => ({ search }),
    // The key carries the authorization scope; a row cached for another identity is never read here.
    loader: ({ context, deps }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        return context.queryClient.query({ ...trackingQueries.list(scope, deps.search), ...TRACKING_REVALIDATE });
    },
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: TrackingListPage,
});
