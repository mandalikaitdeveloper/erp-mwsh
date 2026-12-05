import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { ConditionDetailScreen } from "@/features/warehouse/item-stock/condition/components/condition-detail-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/condition/$slug")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, [PERMISSIONS.warehouse.itemStockFgReject, PERMISSIONS.warehouse.itemStockFgReturn]);
    },
    pendingComponent: TableSkeleton,
    component: ConditionDocumentPage,
});

function ConditionDocumentPage() {
    const { slug } = Route.useParams();
    return <ConditionDetailScreen key={slug} slug={slug} />;
}
