import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { TrackingList } from "@/features/purchase/tracking/components/tracking-list";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { parseTrackingSearch } from "@/features/purchase/tracking/tracking-search";

function TrackingListPage() {
    const search = Route.useSearch();
    const navigate = useNavigate({ from: "/purchase/tracking/" });
    return <TrackingList search={search} onSearchChange={(next) => { void navigate({ search: next }); }} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/")({
    validateSearch: parseTrackingSearch,
    loaderDeps: ({ search }) => ({ search }),
    // A failed prefetch does not throw: the list shows its own retry state.
    loader: ({ context, deps }) => context.queryClient.prefetchQuery(trackingQueries.list(deps.search)),
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: TrackingListPage,
});
