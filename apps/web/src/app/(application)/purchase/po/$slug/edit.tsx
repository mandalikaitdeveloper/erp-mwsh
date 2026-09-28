import { createFileRoute } from "@tanstack/react-router";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { PurchaseOrderEditPage } from "@/features/purchase/po/components";
import { PurchaseOrderAuthReadyGuard, requireAnyPurchaseOrderCapability, resolvePurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";

export const Route = createFileRoute("/(application)/purchase/po/$slug/edit")({
    validateSearch: (search) => search,
    beforeLoad: ({ context }) => requireAnyPurchaseOrderCapability(context.store, "read"),
    loader: async ({ context, params }) => {
        if (!context.store.get(currentUserAtom)) return undefined;
        const detail = await context.queryClient.ensureQueryData(
            poQueries.detail(ParamPurchaseOrderSchema.parse(params).slug),
        );
        const user = context.store.get(currentUserAtom);
        if (!user) return detail;
        const access = resolvePurchaseOrderCapability(detail.category, "draft", {
            permissions: user.permissions ?? [],
            isSuperAdmin: context.store.get(isSuperAdminAtom),
        });
        if (access.status === "denied") {
            throw new ApiClientError(403, `Permission required: ${access.missing.join(", ")}`);
        }
        return detail;
    },
    component: () => <PurchaseOrderAuthReadyGuard><PurchaseOrderEditPage /></PurchaseOrderAuthReadyGuard>,
    errorComponent: PurchaseOrderRouteError,
});
