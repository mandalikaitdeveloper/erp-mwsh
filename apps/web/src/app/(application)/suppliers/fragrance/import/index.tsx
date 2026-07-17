import { createFileRoute } from "@tanstack/react-router";
import { FragranceImportWizard } from "@/features/suppliers/fragrance/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/fragrance/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.fragranceRead),
    component: FragranceImportPage,
});

function FragranceImportPage() {
    return <FragranceImportWizard />;
}
