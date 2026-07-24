import { createFileRoute } from "@tanstack/react-router";
import { IssuanceImport } from "@/features/inventory/issuance/fg/import/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/issuance/fg/import/")({
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceImport),
    component: () => <IssuanceImport />,
});
