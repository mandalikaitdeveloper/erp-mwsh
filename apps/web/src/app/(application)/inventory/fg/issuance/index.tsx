import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { issuanceQueries } from "@/features/inventory/fg/issuance/issuance.queries";
import { channelQueries } from "@/features/inventory/fg/issuance/channel/channel.queries";
import { QueryIssuanceSchema } from "@erp/shared/inventory/fg/issuance/issuance.schema";
import { IssuanceList } from "@/features/inventory/fg/issuance/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";

export const Route = createFileRoute("/(application)/inventory/fg/issuance/")({
    validateSearch: (search) => QueryIssuanceSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead),
    loader: async ({ context, deps }) => {
        await Promise.all([
            context.queryClient.ensureQueryData(issuanceQueries.list(deps.search)),
            context.queryClient.ensureInfiniteQueryData(channelQueries.all({ is_active: true })),
        ]);
    },
    component: () => <IssuanceList />,
    pendingComponent: IssuanceListPending,
    errorComponent: IssuanceListError,
});

function IssuanceListPending() {
    return (
        <div className="flex flex-col gap-5">
            <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6"><TableSkeleton /></CardContent>
            </Card>
        </div>
    );
}

function IssuanceListError({ error }: { error: unknown }) {
    const message = error instanceof ApiClientError ? error.message : "Gagal memuat data pengeluaran FG";
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">{message}</p>
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                Muat Ulang
            </Button>
        </div>
    );
}
