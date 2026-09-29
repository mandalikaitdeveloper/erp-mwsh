import { createFileRoute } from "@tanstack/react-router";
import { QueryPurchaseOrderDeletionAuditSchema } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { deletionAuditQueries } from "@/features/purchase/po/po-deletion-audit.queries";
import { PurchaseOrderDeletionAuditPage } from "@/features/purchase/po/components/po-deletion-audit-page";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";

export const Route = createFileRoute("/(application)/purchase/po/deleted-drafts/")({
    validateSearch: search => QueryPurchaseOrderDeletionAuditSchema.parse(search),
    beforeLoad: ({ context }) => requirePermission(context.store, PURCHASE_ORDER_READ_PERMISSIONS),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(deletionAuditQueries.list(deps.search)),
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderDeletionAuditPage search={Route.useSearch()} />,
});
