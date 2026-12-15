import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { DisposalListScreen } from "@/features/warehouse/stock/disposal/components/disposal-list-screen";
import { validateDisposalSearch } from "@/features/warehouse/stock/disposal/disposal-search";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/stock/rm/disposal/")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmRead);
        requirePermission(context.store, [PERMISSIONS.warehouse.itemStockRmDispose, PERMISSIONS.warehouse.itemStockRmApproveDispose]);
    },
    validateSearch: validateDisposalSearch,
    pendingComponent: TableSkeleton,
    component: DisposalRmListPage,
});

function DisposalRmListPage() {
    return <DisposalListScreen type="rm" />;
}
