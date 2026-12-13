import { createFileRoute } from "@tanstack/react-router";
import { DeliveryDetail } from "@/features/purchase/tracking/components/tracking-detail";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TRACKING_REVALIDATE, isTrackingWithheld, loadTrackingRoute, trackingPoSubject, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { requireTrackingAccess } from "@/features/purchase/tracking/tracking-access";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { parseDeliveryDetailSearch } from "@/features/purchase/tracking/tracking-search";
import { useTrackingDeliveryDetailSearch } from "@/features/purchase/tracking/use.tracking";

function DeliveryDetailPage() {
    const { poSlug } = Route.useParams();
    const search = useTrackingDeliveryDetailSearch(Route.useSearch());
    // One page state per PO: the attempt slot, the open sheet and the saved-refresh notice never carry over to another PO.
    return <DeliveryDetail key={poSlug} poSlug={poSlug} deliverySearch={search.list} itemSlug={search.item} />;
}

// PO Delivery detail: the shipments of one PO. It reads the tracking detail, so the guard is the one of the tracking URLs.
export const Route = createFileRoute("/(application)/purchase/delivery/$poSlug/")({
    beforeLoad: ({ context }) => requireTrackingAccess(context.store),
    // The delivery list search of the visit travels with the PO, so "Kembali ke daftar" restores tab and filters.
    validateSearch: parseDeliveryDetailSearch,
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
    component: DeliveryDetailPage,
});
