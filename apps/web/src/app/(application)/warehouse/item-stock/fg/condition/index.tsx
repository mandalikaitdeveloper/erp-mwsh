import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { ConditionHistoryScreen } from "@/features/warehouse/item-stock/condition/components/condition-history-screen";
import { validateConditionSearch } from "@/features/warehouse/item-stock/condition/condition-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/condition/")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, [PERMISSIONS.warehouse.itemStockFgReject, PERMISSIONS.warehouse.itemStockFgReturn]);
    },
    validateSearch: validateConditionSearch,
    pendingComponent: TableSkeleton,
    component: ConditionHistoryScreen,
});
