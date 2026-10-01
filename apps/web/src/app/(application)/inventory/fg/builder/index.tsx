import { createFileRoute } from "@tanstack/react-router";
import { FGBuilderShell } from "@/features/inventory/fg/builder/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/builder/")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgWrite),
  component: FGBuilderPage,
});

function FGBuilderPage() {
  return <FGBuilderShell />;
}
