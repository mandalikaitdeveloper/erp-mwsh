import { createFileRoute } from "@tanstack/react-router";
import { IssuanceImport } from "@/features/inventory/issuance/fg/import/components";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/issuance/fg/import/")({
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceImport),
    component: () => (
        <IssuanceShell>
            <IssuanceImport />
        </IssuanceShell>
    ),
});
