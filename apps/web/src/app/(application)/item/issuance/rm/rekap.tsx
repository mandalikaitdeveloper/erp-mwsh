import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateIssuanceRekapSearch } from "@/features/item/issuance/issuance-search";
import { IssuanceRekapPage } from "@/features/item/issuance/components/issuance-rekap-page";
import { PERMISSIONS } from "@/shared/permissions";

// Tab "Rekap Bulanan" of RM item issuance.
export const Route = createFileRoute("/(application)/item/issuance/rm/rekap")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.rmIssuanceRead),
    validateSearch: validateIssuanceRekapSearch,
    component: Page,
});

function Page() {
    return <IssuanceRekapPage type="rm" />;
}
