import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { requirePermission } from "@/features/auth/require-permission";
import { isItemStockCardItemId } from "@/features/warehouse/item-stock/card/card-state";
import { OutletCardScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-card-screen";
import { outletItemStockQueries } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { toOutletCardQuery, validateOutletCardSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/$itemId")({
    // The page needs the read key of outlet item stock (FS01). The API answers 403 without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockRead),
    // The input type has no required key, so a typed link names only the keys it sets (the SKU link sets the outlet).
    validateSearch: (raw: Record<string, unknown> & SearchSchemaInput) => validateOutletCardSearch(raw),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, params, deps }) => {
        const user = context.store.get(currentUserAtom);
        const query = toOutletCardQuery(deps.search);
        // A bad id or a URL without an outlet never prefetches: the page says so without a request.
        if (!user || query.outlet === "" || !isItemStockCardItemId(params.itemId)) return;
        // A failed prefetch is not a route error: the page reads again and shows its own 404 and error states.
        return context.queryClient
            .query({ ...outletItemStockQueries.card(user.id, params.itemId, query), staleTime: "static" })
            .catch(() => undefined);
    },
    pendingComponent: TableSkeleton,
    component: OutletCardPage,
});

// The URL holds the state. Each change writes the next search into this route.
function OutletCardPage() {
    const { itemId } = Route.useParams();
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <OutletCardScreen itemId={itemId} search={search} onSearchChange={(next) => void navigate({ search: next })} />;
}
