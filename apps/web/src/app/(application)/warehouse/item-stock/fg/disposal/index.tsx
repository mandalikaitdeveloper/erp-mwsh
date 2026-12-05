import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

// Stub: replaced by T19/T20.
export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/disposal/")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, [PERMISSIONS.warehouse.itemStockFgDispose, PERMISSIONS.warehouse.itemStockFgApproveDispose]);
    },
    component: () => <h1 className="text-2xl font-bold tracking-tight text-foreground">Pemusnahan</h1>,
});
