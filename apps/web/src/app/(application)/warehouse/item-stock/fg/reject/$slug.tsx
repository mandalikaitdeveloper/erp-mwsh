import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { RejectDetailScreen } from "@/features/warehouse/item-stock/reject/components/reject-detail-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/reject/$slug")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgReject);
    },
    pendingComponent: TableSkeleton,
    component: RejectDocumentPage,
});

function RejectDocumentPage() {
    const { slug } = Route.useParams();
    return <RejectDetailScreen key={slug} slug={slug} />;
}
