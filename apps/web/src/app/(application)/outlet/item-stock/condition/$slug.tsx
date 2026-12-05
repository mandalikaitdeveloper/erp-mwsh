import { createFileRoute } from "@tanstack/react-router";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletConditionDetailScreen } from "@/features/warehouse/item-stock/outlet/components/outlet-condition-detail-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/condition/$slug")({
    // The document page needs the read key; "Balik Dokumen" inside it needs the return key (FS01, the API is the authority).
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockRead),
    pendingComponent: TableSkeleton,
    component: OutletConditionDocumentPage,
});

function OutletConditionDocumentPage() {
    const { slug } = Route.useParams();
    return <OutletConditionDetailScreen key={slug} slug={slug} />;
}
