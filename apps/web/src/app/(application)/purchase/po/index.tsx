import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { currentUserAtom } from "@/features/auth/auth.store";
import { startInfiniteQuery } from "@/lib/loader-prefetch";
import { requireWorkOrderTabOrListCategory } from "@/features/purchase/po/candidates/candidates.tab-guard";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { parsePurchaseOrderListSearch } from "@/features/purchase/po/po-list.schema";
import { purchaseOrderFeedQuery, purchaseOrderListTab } from "@/features/purchase/po/po-list-tabs";
import { readPurchaseOrderViewMode } from "@/features/purchase/po/po-view-mode";

export const Route = createFileRoute("/(application)/purchase/po/")({
    validateSearch: parsePurchaseOrderListSearch,
    // The router keeps a key that validateSearch drops, so strip stale `page` and `take` (old links, redirects) from the URL (FD04). The keys left the search type, so the key list is cast.
    search: { middlewares: [stripSearchParams(["page", "take"] as never)] },
    loaderDeps: ({ search }) => ({ search }),
    // One category at a time: a URL without one goes to the first readable category (bugfix 2026-12-02). The tab Kebutuhan WO has its own picker (T62, BR21).
    beforeLoad: ({ context, search }) => requireWorkOrderTabOrListCategory(context.store, search),
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return undefined;
        const tab = purchaseOrderListTab(deps.search);
        // Kebutuhan WO lists WOs through its own card query; it shows no PO document feed.
        if (tab === "wo") return undefined;
        const lineTab = tab === "open" || tab === "received" || tab === "cancelled";
        if (lineTab && readPurchaseOrderViewMode(user.id) === "item") return undefined;
        startInfiniteQuery(context.queryClient, poQueries.feed(purchaseOrderFeedQuery(deps.search)));
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderListPage search={Route.useSearch()} />,
});
