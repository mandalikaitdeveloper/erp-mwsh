import { createFileRoute } from "@tanstack/react-router";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderCapabilityGuard, requirePurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderDraftPage, validatePurchaseOrderDraftSearch } from "@/features/purchase/po/components/draft-route";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";

export const Route = createFileRoute("/(application)/purchase/draft/local/")({
    validateSearch: (search) => validatePurchaseOrderDraftSearch("LOCAL", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePurchaseOrderCapability(context.store, "LOCAL", "read"),
    loader: ({ context, deps }) => context.store.get(currentUserAtom)
        ? context.queryClient.ensureQueryData(poQueries.list(deps.search))
        : undefined,
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderCapabilityGuard category="LOCAL" capability="read"><PurchaseOrderDraftPage category="LOCAL" search={Route.useSearch()} /></PurchaseOrderCapabilityGuard>,
});
