import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderDraftPage, validatePurchaseOrderDraftSearch } from "@/features/purchase/po/components/draft-route";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/draft/import/")({
    validateSearch: (search) => validatePurchaseOrderDraftSearch("IMPORT", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, poPermission("IMPORT", "read")),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderDraftPage category="IMPORT" search={Route.useSearch()} />,
});
