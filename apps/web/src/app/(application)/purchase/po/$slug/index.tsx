import { createFileRoute } from "@tanstack/react-router";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components";
import { requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderAuthReadyGuard } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { currentUserAtom } from "@/features/auth/auth.store";

export const Route = createFileRoute("/(application)/purchase/po/$slug/")({
    validateSearch: (search) => search,
    beforeLoad: ({ context }) => requireAnyPurchaseOrderCapability(context.store, "read"),
    loader: ({ context, params }) => context.store.get(currentUserAtom)
        ? context.queryClient.ensureQueryData(
            poQueries.detail(ParamPurchaseOrderSchema.parse(params).slug),
        )
        : undefined,
    component: () => <PurchaseOrderAuthReadyGuard><PurchaseOrderDetailPage /></PurchaseOrderAuthReadyGuard>,
    errorComponent: PurchaseOrderRouteError,
});
