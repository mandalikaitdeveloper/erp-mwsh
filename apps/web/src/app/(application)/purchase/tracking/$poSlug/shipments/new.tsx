import { createFileRoute } from "@tanstack/react-router";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";
import { TRACKING_REVALIDATE, isTrackingWithheld, loadTrackingRoute, trackingPoSubject, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { useTrackingListSearch } from "@/features/purchase/tracking/use.tracking";
import { parseTrackingSearch } from "@/features/purchase/tracking/tracking-search";

function NewShipmentPage() {
    const { poSlug } = Route.useParams();
    const listSearch = useTrackingListSearch(Route.useSearch());
    return <TrackingShipmentForm poSlug={poSlug} listSearch={listSearch} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/shipments/new")({
    validateSearch: parseTrackingSearch,
    loader: async ({ context, params }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        const options = trackingQueries.detail(scope, params.poSlug, () => trackingAuthScopeFromStore(context.store));
        await loadTrackingRoute(
            context.queryClient,
            options.queryKey,
            () => context.queryClient.query({ ...options, ...TRACKING_REVALIDATE }),
            () => isTrackingWithheld(context.queryClient, scope, trackingPoSubject(params.poSlug)),
        );
    },
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: NewShipmentPage,
});
