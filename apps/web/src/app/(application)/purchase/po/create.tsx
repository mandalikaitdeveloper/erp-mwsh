import { createFileRoute } from "@tanstack/react-router";
import { PurchaseOrderCreatePage } from "@/features/purchase/po/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/purchase/po/create")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.purchase.poCreate),
    component: PurchaseOrderCreatePage,
});