import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { startQuery } from "@/lib/loader-prefetch";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderAuthReadyGuard, requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { poQueries } from "@/features/purchase/po/po.queries";
import { MergePage } from "@/features/purchase/po/merge/components/merge-page";
import { MergeSearchSchema, mergeSelectionOf } from "@/features/purchase/po/merge/merge-search";

export const Route = createFileRoute("/(application)/purchase/po/merge/")({
    validateSearch: (search) => parseListSearch(MergeSearchSchema, search),
    // The write check of the draft category is on the page, once the main draft shows its real category (UX only, FS01).
    beforeLoad: ({ context }) => requireAnyPurchaseOrderCapability(context.store, "read"),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        if (!context.store.get(currentUserAtom)) return;
        const { main } = mergeSelectionOf(deps.search);
        if (main !== null) startQuery(context.queryClient, poQueries.detail(main));
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => {
        const { drafts, main } = mergeSelectionOf(Route.useSearch());
        return <PurchaseOrderAuthReadyGuard><MergePage drafts={drafts} main={main} /></PurchaseOrderAuthReadyGuard>;
    },
});
