import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { AlertTriangle } from "lucide-react";
import { channelQueries } from "@/features/inventory/issuance/channel/channel.queries";
import { QueryIssuanceChannelSchema } from "@erp/shared/inventory/issuance/channel/channel.schema";
import { ChannelManager } from "@/features/inventory/issuance/channel/components";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { guardIssuanceChannelsRoute } from "@/features/inventory/issuance/issuance-route-guards";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/inventory/issuance/channels/")({
    validateSearch: (search) => parseListSearch(QueryIssuanceChannelSchema, search),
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
