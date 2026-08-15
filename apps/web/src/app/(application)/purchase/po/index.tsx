import { createFileRoute } from "@tanstack/react-router";
import { QueryPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/purchase/po/")({
    validateSearch: (search) =>
        QueryPurchaseOrderSchema.parse({
            page: 1,
            take: 25,
            sort_by: "po_date",
            sort_order: "desc",
            ...search,
            open_only: true,
        }),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.purchase.poRead),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    component: PurchaseOrderListPage,
});