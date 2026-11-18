import { createFileRoute } from "@tanstack/react-router";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";
import { TRACKING_REVALIDATE, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseTrackingSearch } from "@/features/purchase/tracking/tracking-search";

function NewShipmentPage() {
    const { poSlug } = Route.useParams();
    return <TrackingShipmentForm poSlug={poSlug} listSearch={Route.useSearch()} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/shipments/new")({
    validateSearch: parseTrackingSearch,
    loader: ({ context, params }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        return context.queryClient.query({ ...trackingQueries.detail(scope, params.poSlug), ...TRACKING_REVALIDATE });
    },
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: NewShipmentPage,
});
