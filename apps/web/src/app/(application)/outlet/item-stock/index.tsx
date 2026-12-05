import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletStockScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-stock-screen";
import { outletItemStockQueries } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { applyOutletSearchPatch, toOutletListQuery, validateOutletItemStockSearch } from "@/features/warehouse/item-stock/outlet/outlet-state";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/")({
    // The screen needs the read key of outlet item stock (FS01). The API answers 403 for a user without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockRead),
    // The input type has no required key, so a typed link names only the keys it sets.
    validateSearch: (raw: Record<string, unknown> & SearchSchemaInput) => validateOutletItemStockSearch(raw),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => {
        const user = context.store.get(currentUserAtom);
        if (!user) return;
        // A failed prefetch is not a route error: the screen reads again and shows its own error state.
        return context.queryClient
            .query({ ...outletItemStockQueries.list(user.id, toOutletListQuery(deps.search)), staleTime: "static" })
            .catch(() => undefined);
    },
    pendingComponent: TableSkeleton,
    component: OutletItemStockPage,
});

// The URL holds the list state. Each change writes the patch into the search of this route.
function OutletItemStockPage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <OutletStockScreen search={search} onSearchChange={(patch) => void navigate({ search: (prev) => applyOutletSearchPatch(prev, patch) })} />;
}
