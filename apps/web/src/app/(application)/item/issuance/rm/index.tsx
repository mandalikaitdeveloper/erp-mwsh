import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { validateIssuanceListSearch } from "@/features/item/issuance/issuance-search";
import { PERMISSIONS } from "@/shared/permissions";

// Tab "Per Periode" of RM item issuance. The list screen mounts here (T14).
export const Route = createFileRoute("/(application)/item/issuance/rm/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.item.rmIssuanceRead),
    validateSearch: validateIssuanceListSearch,
});
