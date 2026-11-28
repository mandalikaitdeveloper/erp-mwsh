import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateIssuanceListSearch } from "@/features/item/issuance/issuance-search";
import { IssuanceListPage } from "@/features/item/issuance/components/issuance-list-page";
import { PERMISSIONS } from "@/shared/permissions";

// Tab "Per Periode" of FG item issuance.
export const Route = createFileRoute("/(application)/item/issuance/fg/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.fgIssuanceRead),
    validateSearch: validateIssuanceListSearch,
    component: Page,
});

function Page() {
    return <IssuanceListPage type="fg" />;
}
