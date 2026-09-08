import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderLifecyclePage, normalizePurchaseOrderLifecycleSearch } from "@/features/purchase/po/components/lifecycle-route";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/local/")({
    validateSearch: (search) => normalizePurchaseOrderLifecycleSearch("LOCAL", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, poPermission("LOCAL", "read")),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderLifecyclePage category="LOCAL" search={Route.useSearch()} />,
});
