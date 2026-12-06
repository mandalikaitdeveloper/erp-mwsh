import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { DisposalEditScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-edit-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/disposal/$slug_/edit")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgDispose);
    },
    pendingComponent: TableSkeleton,
    component: DisposalEditPage,
});

function DisposalEditPage() {
    const { slug } = Route.useParams();
    return <DisposalEditScreen key={slug} slug={slug} />;
}
