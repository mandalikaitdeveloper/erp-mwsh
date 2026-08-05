// apps/web/src/app/(application)/inventory/rm/stock/import/index.tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { RMStockImportWizard } from "@/features/inventory/rm/stock/import/components";

export const Route = createFileRoute(
  "/(application)/inventory/rm/stock/import/",
)({
  beforeLoad: ({ context }) =>
    requirePermission(context.store, PERMISSIONS.inventory.rmStockWrite),
  component: () => <RMStockImportWizard />,
});
