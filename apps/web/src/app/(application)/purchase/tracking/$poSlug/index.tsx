import { createFileRoute } from "@tanstack/react-router";
import { TrackingDetail } from "@/features/purchase/tracking/components/tracking-detail";
import { TrackingRouteError, TrackingRoutePending } from "@/features/purchase/tracking/components/tracking-route-boundary";
import { TRACKING_REVALIDATE, isTrackingWithheld, loadTrackingRoute, trackingPoSubject, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import { useTrackingDeliveryOrigin, useTrackingListSearch } from "@/features/purchase/tracking/use.tracking";
import { parseTrackingDetailSearch } from "@/features/purchase/tracking/tracking-search";

function TrackingDetailPage() {
    const { poSlug } = Route.useParams();
    const search = Route.useSearch();
    const listSearch = useTrackingListSearch(search);
    const deliveryOrigin = useTrackingDeliveryOrigin(search);
    // One page state per PO: the attempt slot, the open sheet and the saved-refresh notice never carry over to another PO.
    return <TrackingDetail key={poSlug} poSlug={poSlug} listSearch={listSearch} deliveryOrigin={deliveryOrigin} />;
}

export const Route = createFileRoute("/(application)/purchase/tracking/$poSlug/")({
    // The list search of the visit travels with the PO, so "Kembali ke daftar" restores tab and filters.
    validateSearch: parseTrackingDetailSearch,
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
    component: TrackingDetailPage,
});
