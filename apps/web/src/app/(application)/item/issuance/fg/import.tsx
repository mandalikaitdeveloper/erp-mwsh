import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateIssuanceImportSearch } from "@/features/item/issuance/import/import-search";
import { IssuanceImportPage } from "@/features/item/issuance/import/components/issuance-import-page";
import { PERMISSIONS } from "@/shared/permissions";

// Import page of FG item issuance. The guard key is the execute key, :import (BR14).
export const Route = createFileRoute("/(application)/item/issuance/fg/import")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.fgIssuanceImport),
    validateSearch: validateIssuanceImportSearch,
    component: Page,
});

function Page() {
    return <IssuanceImportPage type="fg" />;
}
