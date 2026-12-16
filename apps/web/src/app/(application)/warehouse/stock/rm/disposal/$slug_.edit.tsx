import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { DisposalEditScreen } from "@/features/warehouse/stock/disposal/components/disposal-edit-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/stock/rm/disposal/$slug_/edit")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmDispose);
    },
    pendingComponent: TableSkeleton,
    component: DisposalRmEditPage,
});

function DisposalRmEditPage() {
    const { slug } = Route.useParams();
    return <DisposalEditScreen key={slug} slug={slug} type="rm" />;
}
