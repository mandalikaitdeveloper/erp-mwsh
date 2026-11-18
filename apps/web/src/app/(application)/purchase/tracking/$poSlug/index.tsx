import { createFileRoute } from "@tanstack/react-router";
import { TrackingDetail } from "@/features/purchase/tracking/components/tracking-detail";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";

function TrackingDetailPage() {
    const { poSlug } = Route.useParams();
    return <TrackingDetail poSlug={poSlug} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/")({
    // A failed prefetch does not throw: the page shows its own error and retry state.
    loader: ({ context, params }) => context.queryClient.prefetchQuery(trackingQueries.detail(params.poSlug)),
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: TrackingDetailPage,
});
