import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletReturnDetailScreen } from "@/features/warehouse/item-stock/outlet-return/components/outlet-return-detail-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/outlet-return/$slug")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgOutletReturn);
    },
    pendingComponent: TableSkeleton,
    component: OutletReturnDocumentPage,
});

function OutletReturnDocumentPage() {
    const { slug } = Route.useParams();
    return <OutletReturnDetailScreen key={slug} slug={slug} />;
}
