import { createFileRoute } from "@tanstack/react-router";
import { RMImportWizard } from "@/features/inventory/rm/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/rm/import/")({
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.inventory.rmWrite),
    component: RMImportPage,
});

function RMImportPage() {
    return <RMImportWizard />;
}
