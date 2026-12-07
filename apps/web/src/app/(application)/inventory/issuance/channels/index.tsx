import { createFileRoute } from "@tanstack/react-router";
import type { jotaiStore } from "@/lib/store";
import { AlertTriangle } from "lucide-react";
import { channelQueries } from "@/features/inventory/issuance/channel/channel.queries";
import { QueryIssuanceChannelSchema } from "@erp/shared/inventory/issuance/channel/channel.schema";
import { ChannelManager } from "@/features/inventory/issuance/channel/components";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { startQuery } from "@/lib/loader-prefetch";

type Store = typeof jotaiStore;

export function guardIssuanceChannelsRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.issuanceChannelManage);
}

export const Route = createFileRoute("/(application)/inventory/issuance/channels/")({
    validateSearch: (search) => QueryIssuanceChannelSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => guardIssuanceChannelsRoute(context.store),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, channelQueries.list(deps.search));
    },
    component: () => (
        <IssuanceShell>
            <ChannelManager />
        </IssuanceShell>
    ),
    errorComponent: ChannelsError,
});

function ChannelsError({ error }: { error: unknown }) {
    const message = error instanceof ApiClientError ? error.message : "Gagal memuat data channel";
    return (
        <IssuanceShell>
            <div className="flex flex-col items-center justify-center gap-3 py-24">
                <AlertTriangle className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-bold text-foreground">{message}</p>
                <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                    Muat Ulang
                </Button>
            </div>
        </IssuanceShell>
    );
}
