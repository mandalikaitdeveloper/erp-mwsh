import { createFileRoute } from "@tanstack/react-router";
import { FGImportWizard } from "@/features/inventory/fg/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/import/")({
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.inventory.fgWrite),
    component: FGImportPage,
});

function FGImportPage() {
    return <FGImportWizard />;
}
