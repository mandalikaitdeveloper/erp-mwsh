import { createFileRoute } from "@tanstack/react-router";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";

function NewShipmentPage() {
    const { poSlug } = Route.useParams();
    return <TrackingShipmentForm poSlug={poSlug} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/shipments/new")({
    loader: ({ context, params }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        return context.queryClient.query(trackingQueries.detail(scope, params.poSlug));
    },
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: NewShipmentPage,
});
