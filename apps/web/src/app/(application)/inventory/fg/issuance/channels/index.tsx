import { createFileRoute } from "@tanstack/react-router";
import { channelQueries } from "@/features/inventory/fg/issuance/channel/channel.queries";
import { QueryChannelSchema } from "@erp/shared/inventory/fg/issuance/channel/channel.schema";
import { ChannelManager } from "@/features/inventory/fg/issuance/channel/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/inventory/fg/issuance/channels/")({
    validateSearch: (search) => QueryChannelSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceChManage),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(channelQueries.list(deps.search)),
    component: () => <ChannelManager />,
});
