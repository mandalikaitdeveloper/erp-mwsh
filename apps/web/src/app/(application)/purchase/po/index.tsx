import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { currentUserAtom } from "@/features/auth/auth.store";
import { startInfiniteQuery } from "@/lib/loader-prefetch";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { requirePurchaseOrderListCategory } from "@/features/purchase/po/po-capability-guard";
import { parsePurchaseOrderListSearch } from "@/features/purchase/po/po-list.schema";
import { purchaseOrderFeedQuery, purchaseOrderListTab } from "@/features/purchase/po/po-list-tabs";
import { purchaseOrderTabView, readPurchaseOrderViewMode } from "@/features/purchase/po/po-view-mode";

export const Route = createFileRoute("/(application)/purchase/po/")({
    validateSearch: parsePurchaseOrderListSearch,
    // The router keeps a key that validateSearch drops, so strip stale `page`, `take` (FD04) and the removed WO period keys (BR1) of old links from the URL. The keys left the search type, so the key list is cast.
    search: { middlewares: [stripSearchParams(["page", "take", "wo_month", "wo_year"] as never)] },
    loaderDeps: ({ search }) => ({ search }),
    // One category at a time: a URL without one goes to the first readable category (bugfix 2026-12-02). Every tab needs a purchase read key; no Forecast key opens the list (BR1).
    beforeLoad: ({ context, search }) => requirePurchaseOrderListCategory(context.store, search),
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return undefined;
        const tab = purchaseOrderListTab(deps.search);
        // The item view reads its own feed in the component; no document feed starts for it.
        if (purchaseOrderTabView(tab, readPurchaseOrderViewMode(user.id)) === "item") return undefined;
        startInfiniteQuery(context.queryClient, poQueries.feed(purchaseOrderFeedQuery(deps.search)));
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderListPage search={Route.useSearch()} />,
});
