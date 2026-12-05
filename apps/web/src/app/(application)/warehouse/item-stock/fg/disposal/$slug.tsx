import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { DisposalDetailScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-detail-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/disposal/$slug")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, [PERMISSIONS.warehouse.itemStockFgDispose, PERMISSIONS.warehouse.itemStockFgApproveDispose]);
    },
    pendingComponent: TableSkeleton,
    component: DisposalDocumentPage,
});

function DisposalDocumentPage() {
    const { slug } = Route.useParams();
    return <DisposalDetailScreen key={slug} slug={slug} />;
}
