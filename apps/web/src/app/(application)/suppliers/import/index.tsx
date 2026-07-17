import { createFileRoute } from "@tanstack/react-router";
import { SupplierImportWizard } from "@/features/suppliers/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.read),
    component: SupplierImportPage,
});

function SupplierImportPage() {
    return <SupplierImportWizard />;
}
