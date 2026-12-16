import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { OutletDetail } from "@/features/outlet/components/detail";
import { OutletDetailError, OutletDetailPending } from "@/features/outlet/components/outlet-detail-states";

export const Route = createFileRoute("/(application)/outlet/$slug/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.read),
    // The outlet info is awaited, so a missing outlet shows the route 404 page. The page has no stock query (BR11).
    loader: async ({ context, params }) => {
        if (!context.store.get(currentUserAtom)) return;
        await context.queryClient.query({ ...outletQueries.detail(params.slug), staleTime: "static" });
    },
    component: OutletDetailPage,
    pendingComponent: OutletDetailPending,
    errorComponent: OutletDetailError,
});

function OutletDetailPage() {
    const { slug } = Route.useParams();
    return <OutletDetail slug={slug} />;
}
