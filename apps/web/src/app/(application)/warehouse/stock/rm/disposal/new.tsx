import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { DisposalNewScreen } from "@/features/warehouse/stock/disposal/components/disposal-new-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/stock/rm/disposal/new")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockRmDispose);
    },
    component: DisposalRmNewPage,
});

function DisposalRmNewPage() {
    return <DisposalNewScreen type="rm" />;
}
