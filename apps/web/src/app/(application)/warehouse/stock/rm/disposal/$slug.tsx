import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { DisposalDetailScreen } from "@/features/warehouse/stock/disposal/components/disposal-detail-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/stock/rm/disposal/$slug")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmRead);
        requirePermission(context.store, [PERMISSIONS.warehouse.itemStockRmDispose, PERMISSIONS.warehouse.itemStockRmApproveDispose]);
    },
    pendingComponent: TableSkeleton,
    component: DisposalRmDocumentPage,
});

function DisposalRmDocumentPage() {
    const { slug } = Route.useParams();
    return <DisposalDetailScreen key={slug} slug={slug} type="rm" />;
}
