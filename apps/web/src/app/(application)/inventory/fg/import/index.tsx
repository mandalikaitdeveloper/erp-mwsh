import { createFileRoute } from "@tanstack/react-router";
import { FGImportWizard } from "@/features/inventory/fg/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgRead),
    component: FGImportPage,
});

function FGImportPage() {
    return <FGImportWizard />;
}
