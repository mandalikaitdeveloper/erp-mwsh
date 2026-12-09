import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { QueryPurchaseOrderDeletionAuditSchema } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { startQuery } from "@/lib/loader-prefetch";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { deletionAuditQueries } from "@/features/purchase/po/po-deletion-audit.queries";
import { PurchaseOrderDeletionAuditPage } from "@/features/purchase/po/components/po-deletion-audit-page";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";

export const Route = createFileRoute("/(application)/purchase/po/deleted-drafts/")({
    validateSearch: (search) => parseListSearch(QueryPurchaseOrderDeletionAuditSchema, search),
    beforeLoad: ({ context }) => requirePermission(context.store, PURCHASE_ORDER_READ_PERMISSIONS),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, deletionAuditQueries.list(deps.search));
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderDeletionAuditPage search={Route.useSearch()} />,
});
