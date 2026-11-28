import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { CatatPage } from "@/features/item/issuance/catat/catat-page";
import { validateIssuanceCatatSearch } from "@/features/item/issuance/issuance-search";
import { PERMISSIONS } from "@/shared/permissions";

// Catat page of FG item issuance. It needs :write, not :read (BR14).
export const Route = createFileRoute("/(application)/item/issuance/fg/catat")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.fgIssuanceWrite),
    validateSearch: validateIssuanceCatatSearch,
    component: Page,
});

function Page() {
    return <CatatPage type="fg" search={Route.useSearch()} />;
}
