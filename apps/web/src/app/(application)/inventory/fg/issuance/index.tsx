import { createFileRoute } from "@tanstack/react-router";
import { issuanceQueries } from "@/features/inventory/fg/issuance/issuance.queries";
import { channelQueries } from "@/features/inventory/fg/issuance/channel/channel.queries";
import { QueryIssuanceSchema } from "@erp/shared/inventory/fg/issuance/issuance.schema";
import { IssuanceList } from "@/features/inventory/fg/issuance/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/issuance/")({
    validateSearch: (search) => QueryIssuanceSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead),
    loader: async ({ context, deps }) => {
        await context.queryClient.ensureQueryData(issuanceQueries.list(deps.search));
        await context.queryClient.ensureQueryData(channelQueries.list({ is_active: true }));
    },
    component: () => <IssuanceList />,
});
