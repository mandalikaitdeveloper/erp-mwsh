import { createFileRoute, redirect } from "@tanstack/react-router";
import { QueryPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import {
    firstReadablePurchaseOrderCategory,
    requireAnyPurchaseOrderCapability,
    requirePurchaseOrderCapability,
} from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { readPurchaseOrderViewMode } from "@/features/purchase/po/po-view-mode";

export const Route = createFileRoute("/(application)/purchase/po/")({
    validateSearch: (search) => QueryPurchaseOrderSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context, search }) => {
        requireAnyPurchaseOrderCapability(context.store, "read");

        if (search.category) {
            requirePurchaseOrderCapability(context.store, search.category, "read");
            return;
        }

        const user = context.store.get(currentUserAtom);
        const category = firstReadablePurchaseOrderCategory({
            permissions: user?.permissions ?? [],
            isSuperAdmin: context.store.get(isSuperAdminAtom),
        });

        if (category) {
            throw redirect({
                to: "/purchase/po",
                search: { ...search, category, status: search.status ?? "DRAFT" },
            });
        }
    },
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user || !deps.search.category) return undefined;
        if (deps.search.status !== "DRAFT" && readPurchaseOrderViewMode(user.id) === "item") {
            return undefined;
        }
        return context.queryClient.prefetchInfiniteQuery(poQueries.feed(deps.search));
    },
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderListPage search={Route.useSearch()} />,
});
