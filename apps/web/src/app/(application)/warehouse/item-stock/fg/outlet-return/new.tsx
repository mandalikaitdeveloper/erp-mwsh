import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletReturnNewScreen } from "@/features/warehouse/item-stock/outlet-return/components/outlet-return-new-screen";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/outlet-return/new")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgOutletReturn);
    },
    component: OutletReturnNewScreen,
});
