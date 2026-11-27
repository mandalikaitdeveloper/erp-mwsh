import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateIssuanceRekapSearch } from "@/features/item/issuance/issuance-search";
import { PERMISSIONS } from "@/shared/permissions";

// Tab "Rekap Bulanan" of FG item issuance. The rekap screen mounts here (T14).
export const Route = createFileRoute("/(application)/item/issuance/fg/rekap")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.fgIssuanceRead),
    validateSearch: validateIssuanceRekapSearch,
});
