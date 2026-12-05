import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

// Stub: replaced by T18.
export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/condition/$slug")({
    beforeLoad: ({ context }) => {
        requirePermission(context.store, PERMISSIONS.warehouse.itemStockFgRead);
    },
    component: () => <h1 className="text-2xl font-bold tracking-tight text-foreground">Dokumen Kondisi</h1>,
});
