import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { currentUserAtom } from "@/features/auth/auth.store";
import {
    requireAnyPurchaseOrderCapability,
    requirePurchaseOrderCapability,
} from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";
import { PurchaseOrderRouteError, PurchaseOrderRoutePending } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { parsePurchaseOrderListSearch } from "@/features/purchase/po/po-list.schema";
import { purchaseOrderFeedQuery, purchaseOrderListTab } from "@/features/purchase/po/po-list-tabs";
import { readPurchaseOrderViewMode } from "@/features/purchase/po/po-view-mode";

export const Route = createFileRoute("/(application)/purchase/po/")({
    validateSearch: parsePurchaseOrderListSearch,
    // The router keeps a key that validateSearch drops, so strip stale `page` and `take` (old links, redirects) from the URL (FD04). The keys left the search type, so the key list is cast.
    search: { middlewares: [stripSearchParams(["page", "take"] as never)] },
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context, search }) => {
        requireAnyPurchaseOrderCapability(context.store, "read");
        // No category in the URL means Semua kategori: the API scopes it to the categories the user can read.
        if (search.category) requirePurchaseOrderCapability(context.store, search.category, "read");
    },
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return undefined;
        const tab = purchaseOrderListTab(deps.search);
        const lineTab = tab === "open" || tab === "received" || tab === "cancelled";
        if (lineTab && readPurchaseOrderViewMode(user.id) === "item") return undefined;
        return context.queryClient.infiniteQuery({ ...poQueries.feed(purchaseOrderFeedQuery(deps.search)), staleTime: "static" });
    },
    pendingComponent: PurchaseOrderRoutePending,
    errorComponent: PurchaseOrderRouteError,
    component: () => <PurchaseOrderListPage search={Route.useSearch()} />,
});
