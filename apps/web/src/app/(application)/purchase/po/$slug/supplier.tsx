import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderAuthReadyGuard, requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { assertPurchaseOrderNotGone, poQueries } from "@/features/purchase/po/po.queries";
import { SupplierChangePage } from "@/features/purchase/po/supplier-change/components/supplier-change-page";
import { SupplierChangeSearchSchema, supplierChangeLinesOf } from "@/features/purchase/po/supplier-change/supplier-change-search";

export const Route = createFileRoute("/(application)/purchase/po/$slug/supplier")({
    validateSearch: (search) => parseListSearch(SupplierChangeSearchSchema, search),
    // The write check of the draft category is on the page, once the PO shows its real category (UX only, FS01).
    beforeLoad: ({ context }) => requireAnyPurchaseOrderCapability(context.store, "read"),
    loader: ({ context, params }) => {
        if (!context.store.get(currentUserAtom)) return undefined;
        const { slug } = ParamPurchaseOrderSchema.parse(params);
        assertPurchaseOrderNotGone(context.queryClient, slug);
        return context.queryClient.query({ ...poQueries.detail(slug), staleTime: "static" });
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => {
        const { slug } = Route.useParams();
        const search = Route.useSearch();
        return <PurchaseOrderAuthReadyGuard><SupplierChangePage slug={slug} lines={supplierChangeLinesOf(search)} /></PurchaseOrderAuthReadyGuard>;
    },
});
