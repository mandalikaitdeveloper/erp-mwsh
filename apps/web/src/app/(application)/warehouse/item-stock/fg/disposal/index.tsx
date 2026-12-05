import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { DisposalListScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-list-screen";
import { validateDisposalSearch } from "@/features/warehouse/item-stock/disposal/disposal-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/disposal/")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, [PERMISSIONS.warehouse.itemStockFgDispose, PERMISSIONS.warehouse.itemStockFgApproveDispose]);
    },
    validateSearch: validateDisposalSearch,
    pendingComponent: TableSkeleton,
    component: DisposalListScreen,
});
