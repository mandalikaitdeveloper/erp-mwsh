import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateIssuanceRekapSearch } from "@/features/item/issuance/issuance-search";
import { IssuanceRekapPage } from "@/features/item/issuance/components/issuance-rekap-page";
import { PERMISSIONS } from "@/shared/permissions";

// Tab "Rekap Bulanan" of FG item issuance.
export const Route = createFileRoute("/(application)/item/issuance/fg/rekap")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.fgIssuanceRead),
    validateSearch: validateIssuanceRekapSearch,
    component: Page,
});

function Page() {
    return <IssuanceRekapPage type="fg" />;
}
