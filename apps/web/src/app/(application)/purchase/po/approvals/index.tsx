import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderApprovalPage, validatePurchaseOrderApprovalSearch } from "@/features/purchase/po/components/approval-route";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { anyPurchaseApprovePermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/approvals/")({
    validateSearch: validatePurchaseOrderApprovalSearch,
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, anyPurchaseApprovePermission()),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.approvals(deps.search)),
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderApprovalPage search={Route.useSearch()} />,
});
