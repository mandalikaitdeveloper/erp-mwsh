import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateIssuanceListSearch } from "@/features/item/issuance/issuance-search";
import { IssuanceListPage } from "@/features/item/issuance/components/issuance-list-page";
import { PERMISSIONS } from "@/shared/permissions";

// Tab "Per Periode" of RM item issuance.
export const Route = createFileRoute("/(application)/item/issuance/rm/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.rmIssuanceRead),
    validateSearch: validateIssuanceListSearch,
    component: Page,
});

function Page() {
    return <IssuanceListPage type="rm" />;
}
