import { createFileRoute, type SearchSchemaInput } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { currentUserAtom } from "@/features/auth/auth.store";
import { requirePermission } from "@/features/auth/require-permission";
import { itemStockCardQueries } from "@/features/warehouse/item-stock/card/card.queries";
import { isItemStockCardItemId, toCardQuery, validateItemStockCardSearch } from "@/features/warehouse/item-stock/card/card-state";
import { KartuStokScreen } from "@/features/warehouse/item-stock/card/components/card-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/rm/$itemId/kartu-stok")({
    // The page needs the read key of RM item stock, for every Warehouse (BR18, FS01). The API answers 403 without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmRead),
    // The input type has no required key, so a typed link names only the keys it sets (the SKU link sets the Warehouse).
    validateSearch: (raw: Record<string, unknown> & SearchSchemaInput) => validateItemStockCardSearch(raw),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, params, deps }) => {
        const user = context.store.get(currentUserAtom);
        // A bad id never prefetches: the page shows "Item tidak ditemukan." without a request (F1).
        if (!user || !isItemStockCardItemId(params.itemId)) return;
        // A failed prefetch is not a route error: the page reads again and shows its own 404 and error states (ui.md → States).
        return context.queryClient
            .query({ ...itemStockCardQueries.card(user.id, "rm", params.itemId, toCardQuery(deps.search)), staleTime: "static" })
            .catch(() => undefined);
    },
    pendingComponent: TableSkeleton,
    component: ItemStockRmCardPage,
});

// The URL holds the list state. Each change writes the next search into this route.
function ItemStockRmCardPage() {
    const { itemId } = Route.useParams();
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <KartuStokScreen type="rm" itemId={itemId} search={search} onSearchChange={(next) => void navigate({ search: next })} />;
}
