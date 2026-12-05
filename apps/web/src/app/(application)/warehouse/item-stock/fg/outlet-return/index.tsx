import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

// Stub: replaced by T19/T20.
export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/outlet-return/")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgOutletReturn);
    },
    component: () => <h1 className="text-2xl font-bold tracking-tight text-foreground">Retur Outlet</h1>,
});
