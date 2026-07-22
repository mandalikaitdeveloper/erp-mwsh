import { createFileRoute } from "@tanstack/react-router";
import { QueryIssuanceRekapSchema } from "@erp/shared/inventory/fg/issuance/issuance.schema";
import { IssuanceRekap } from "@/features/inventory/fg/issuance/components/rekap";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/issuance/rekap/")({
    validateSearch: (search) => QueryIssuanceRekapSchema.parse(search),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead),
    component: () => <IssuanceRekap />,
});
