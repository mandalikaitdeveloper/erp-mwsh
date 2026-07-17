import { createFileRoute } from "@tanstack/react-router";
import { RMImportWizard } from "@/features/inventory/rm/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/rm/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.rmRead),
    component: RMImportPage,
});

function RMImportPage() {
    return <RMImportWizard />;
}
