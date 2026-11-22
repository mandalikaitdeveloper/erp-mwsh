import { createFileRoute } from "@tanstack/react-router";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";
import { TRACKING_REVALIDATE, isTrackingWithheld, loadTrackingRoute, trackingPoSubject, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { useTrackingListSearch } from "@/features/purchase/tracking/use.tracking";
import { parseTrackingSearch } from "@/features/purchase/tracking/tracking-search";

function EditShipmentPage() {
    const { poSlug, shipmentSlug } = Route.useParams();
    const listSearch = useTrackingListSearch(Route.useSearch());
    return <TrackingShipmentForm poSlug={poSlug} shipmentSlug={shipmentSlug} listSearch={listSearch} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/shipments/$shipmentSlug")({
    validateSearch: parseTrackingSearch,
    // Both records load in parallel. The loader returns nothing: the router keeps no copy of the PO or the shipment.
    loader: async ({ context, params }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        const current = () => trackingAuthScopeFromStore(context.store);
        const detail = trackingQueries.detail(scope, params.poSlug, current);
        const shipment = trackingQueries.shipment(scope, params.poSlug, params.shipmentSlug, current);
        const denied = () => isTrackingWithheld(context.queryClient, scope, trackingPoSubject(params.poSlug));
        await Promise.all([
            loadTrackingRoute(context.queryClient, detail.queryKey, () => context.queryClient.query({ ...detail, ...TRACKING_REVALIDATE }), denied),
            loadTrackingRoute(context.queryClient, shipment.queryKey, () => context.queryClient.query({ ...shipment, ...TRACKING_REVALIDATE }), denied),
        ]);
    },
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: EditShipmentPage,
});
