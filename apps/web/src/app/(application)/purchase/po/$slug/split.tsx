import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderAuthReadyGuard, requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { assertPurchaseOrderNotGone, poQueries } from "@/features/purchase/po/po.queries";
import { SplitPage } from "@/features/purchase/po/split/components/split-page";
import { SplitSearchSchema } from "@/features/purchase/po/split/split-search";

export const Route = createFileRoute("/(application)/purchase/po/$slug/split")({
    validateSearch: (search) => parseListSearch(SplitSearchSchema, search),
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
        const { kind } = Route.useSearch();
        return <PurchaseOrderAuthReadyGuard><SplitPage slug={slug} kind={kind} /></PurchaseOrderAuthReadyGuard>;
    },
});
