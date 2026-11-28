import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { CatatPage } from "@/features/item/issuance/catat/catat-page";
import { validateIssuanceCatatSearch } from "@/features/item/issuance/issuance-search";
import { PERMISSIONS } from "@/shared/permissions";

// Catat page of RM item issuance. It needs :write, not :read (BR14).
export const Route = createFileRoute("/(application)/item/issuance/rm/catat")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.rmIssuanceWrite),
    validateSearch: validateIssuanceCatatSearch,
    component: Page,
});

function Page() {
    return <CatatPage type="rm" search={Route.useSearch()} />;
}
