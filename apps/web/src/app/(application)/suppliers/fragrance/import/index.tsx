import { createFileRoute } from "@tanstack/react-router";
import { FragranceImportWizard } from "@/features/suppliers/fragrance/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/suppliers/fragrance/import/")({
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.supplier.fragranceCreate),
    component: FragranceImportPage,
});

function FragranceImportPage() {
    return <FragranceImportWizard />;
}
