import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { StockListScreen } from "@/features/warehouse/item-stock/stock/components/stock-list-screen";
import {
    ItemStockRouteSearchSchema,
    applyStockSearchPatch,
    type ItemStockSearch,
} from "@/features/warehouse/item-stock/stock/components/stock-state";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/rm/")({
    // The screen needs the read key of RM item stock (FS01). The API answers 403 for a user without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmRead),
    validateSearch: (search: Record<string, unknown>): ItemStockSearch => ItemStockRouteSearchSchema.parse(search),
    pendingComponent: TableSkeleton,
    component: ItemStockRmPage,
});

// The URL holds the list state. Each change writes the patch into the search of this route.
function ItemStockRmPage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
        <StockListScreen
            type="rm"
            search={search}
            onSearchChange={(patch) => void navigate({ search: (prev) => applyStockSearchPatch(prev, patch) })}
        />
    );
}
