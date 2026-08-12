import { createFileRoute } from "@tanstack/react-router";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { PurchaseOrderEditPage } from "@/features/purchase/po/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/purchase/po/$slug/edit")({
    validateSearch: (search) => search,
    beforeLoad: ({ context }) =>
        requirePermission(context.store, [
            PERMISSIONS.purchase.poCreate,
            PERMISSIONS.purchase.poRead,
        ]),
    loader: ({ context, params }) =>
        context.queryClient.ensureQueryData(
            poQueries.detail(ParamPurchaseOrderSchema.parse(params).slug),
        ),
    component: PurchaseOrderEditPage,
});