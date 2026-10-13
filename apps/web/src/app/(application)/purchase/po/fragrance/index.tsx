import { createFileRoute } from "@tanstack/react-router";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderCapabilityGuard, requirePurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderLifecyclePage, normalizePurchaseOrderLifecycleSearch } from "@/features/purchase/po/components/lifecycle-route";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { readPurchaseOrderViewMode } from "@/features/purchase/po/po-view-mode";

export const Route = createFileRoute("/(application)/purchase/po/fragrance/")({
    validateSearch: (search) => normalizePurchaseOrderLifecycleSearch("FRAGRANCE", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePurchaseOrderCapability(context.store, "FRAGRANCE", "read"),
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        // The per-item view fetches its own rows; skip the unused per-PO list prefetch.
        return user && readPurchaseOrderViewMode(user.id) === "po"
            ? context.queryClient.ensureQueryData(poQueries.list(deps.search))
            : undefined;
    },
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderCapabilityGuard category="FRAGRANCE" capability="read"><PurchaseOrderLifecyclePage category="FRAGRANCE" search={Route.useSearch()} /></PurchaseOrderCapabilityGuard>,
});
