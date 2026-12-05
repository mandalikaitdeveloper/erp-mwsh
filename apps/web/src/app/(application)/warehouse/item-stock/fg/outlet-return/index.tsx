import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletReturnListScreen } from "@/features/warehouse/item-stock/outlet-return/components/outlet-return-list-screen";
import { validateOutletReturnSearch } from "@/features/warehouse/item-stock/outlet-return/outlet-return-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/outlet-return/")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgOutletReturn);
    },
    validateSearch: validateOutletReturnSearch,
    pendingComponent: TableSkeleton,
    component: OutletReturnListScreen,
});
