import { createFileRoute } from "@tanstack/react-router";
import { SupplierImportWizard } from "@/features/suppliers/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/import/")({
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.supplier.create),
    component: SupplierImportPage,
});

function SupplierImportPage() {
    return <SupplierImportWizard />;
}
