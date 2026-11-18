import { createFileRoute } from "@tanstack/react-router";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";

function EditShipmentPage() {
    const { poSlug, shipmentSlug } = Route.useParams();
    return <TrackingShipmentForm poSlug={poSlug} shipmentSlug={shipmentSlug} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/shipments/$shipmentSlug")({
    loader: ({ context, params }) =>
        Promise.all([
            context.queryClient.prefetchQuery(trackingQueries.detail(params.poSlug)),
            context.queryClient.prefetchQuery(trackingQueries.shipment(params.poSlug, params.shipmentSlug)),
        ]),
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: EditShipmentPage,
});
