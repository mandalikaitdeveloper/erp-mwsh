import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { RejectHistoryScreen } from "@/features/warehouse/item-stock/reject/components/reject-history-screen";
import { validateRejectSearch } from "@/features/warehouse/item-stock/reject/reject-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/reject/")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgReject);
    },
    validateSearch: validateRejectSearch,
    pendingComponent: TableSkeleton,
    component: RejectHistoryScreen,
});
