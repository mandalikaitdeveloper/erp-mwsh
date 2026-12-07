import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { startQuery } from "@/lib/loader-prefetch";
import { PurchaseOrderApprovalPage, validatePurchaseOrderApprovalSearch } from "@/features/purchase/po/components/approval-route";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { anyPurchaseApprovePermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/approvals/")({
    validateSearch: validatePurchaseOrderApprovalSearch,
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, anyPurchaseApprovePermission()),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, poQueries.approvals(deps.search));
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderApprovalPage search={Route.useSearch()} />,
});
