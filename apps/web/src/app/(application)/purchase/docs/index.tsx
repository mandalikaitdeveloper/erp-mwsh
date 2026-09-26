import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { PurchaseGuidePage } from "@/features/purchase/docs/purchase-guide-page";

export const Route = createFileRoute("/(application)/purchase/docs/")({
  beforeLoad: ({ context }) => requirePermission(context.store, PURCHASE_ORDER_READ_PERMISSIONS),
  component: PurchaseGuidePage,
});
