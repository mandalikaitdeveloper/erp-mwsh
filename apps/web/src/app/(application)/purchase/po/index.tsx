import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { QueryPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/")({
    validateSearch: (search) =>
        QueryPurchaseOrderSchema.parse({
            page: 1,
            take: 25,
            sort_by: "po_date",
            sort_order: "desc",
            ...search,
        }),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PURCHASE_ORDER_READ_PERMISSIONS),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    component: OpenPoListPage,
});

function OpenPoListPage() {
    const navigate = useNavigate({ from: "/purchase/po/" });
    return (
        <PurchaseOrderListPage
            mode="open"
            onPatchSearch={(next) => {
                void navigate({ search: (current) => QueryPurchaseOrderSchema.parse({ ...current, ...next }) });
            }}
        />
    );
}
