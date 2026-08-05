// apps/web/src/app/(application)/inventory/fg/stock/import/index.tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { FGStockImportWizard } from "@/features/inventory/fg/stock/import/components";

export const Route = createFileRoute(
  "/(application)/inventory/fg/stock/import/",
)({
  beforeLoad: ({ context }) =>
    requirePermission(context.store, PERMISSIONS.inventory.fgStockWrite),
  component: () => <FGStockImportWizard />,
});
