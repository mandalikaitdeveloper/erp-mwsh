import { createFileRoute } from "@tanstack/react-router";
import { IssuanceImport } from "@/features/inventory/fg/issuance/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/issuance/import/")({
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceImport),
    component: () => <IssuanceImport />,
});
