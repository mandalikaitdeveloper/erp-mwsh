import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { deletionAuditQueries } from "@/features/purchase/po/po-deletion-audit.queries";
import { PurchaseOrderDeletionAuditDetail } from "@/features/purchase/po/components/po-deletion-audit-page";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";

export const Route = createFileRoute("/(application)/purchase/po/deleted-drafts/$id")({
    beforeLoad: ({ context }) => requirePermission(context.store, PURCHASE_ORDER_READ_PERMISSIONS),
    loader: ({ context, params }) => context.queryClient.ensureQueryData(deletionAuditQueries.detail(params.id)),
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderDeletionAuditDetail id={Route.useParams().id} />,
});
