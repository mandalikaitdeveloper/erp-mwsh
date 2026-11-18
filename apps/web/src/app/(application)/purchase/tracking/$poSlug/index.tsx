import { createFileRoute } from "@tanstack/react-router";
import { TrackingDetail } from "@/features/purchase/tracking/components/tracking-detail";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TRACKING_REVALIDATE, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";

function TrackingDetailPage() {
    const { poSlug } = Route.useParams();
    return <TrackingDetail poSlug={poSlug} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/")({
    loader: ({ context, params }) => {
        const scope = trackingAuthScopeFromStore(context.store);
        if (scope === "") return;
        return context.queryClient.query({ ...trackingQueries.detail(scope, params.poSlug), ...TRACKING_REVALIDATE });
    },
    pendingComponent: TrackingRoutePending,
    errorComponent: TrackingRouteError,
    component: TrackingDetailPage,
});
