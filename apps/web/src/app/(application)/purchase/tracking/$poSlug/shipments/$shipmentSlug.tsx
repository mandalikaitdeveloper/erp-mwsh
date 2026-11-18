import { createFileRoute } from "@tanstack/react-router";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";
import { TRACKING_REVALIDATE, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseTrackingSearch } from "@/features/purchase/tracking/tracking-search";

function EditShipmentPage() {
    const { poSlug, shipmentSlug } = Route.useParams();
    return <TrackingShipmentForm poSlug={poSlug} shipmentSlug={shipmentSlug} listSearch={Route.useSearch()} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/shipments/$shipmentSlug")({
    validateSearch: parseTrackingSearch,
    loader: ({ context, params }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        return Promise.all([
            context.queryClient.query({ ...trackingQueries.detail(scope, params.poSlug), ...TRACKING_REVALIDATE }),
            context.queryClient.query({ ...trackingQueries.shipment(scope, params.poSlug, params.shipmentSlug), ...TRACKING_REVALIDATE }),
        ]);
    },
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: EditShipmentPage,
});
