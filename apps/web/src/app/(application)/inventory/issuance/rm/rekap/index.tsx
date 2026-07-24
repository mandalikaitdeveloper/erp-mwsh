import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { QueryRMIssuanceRekapSchema } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { rmIssuanceQueries } from "@/features/inventory/issuance/rm/issuance.queries";
import { RMIssuanceRekap } from "@/features/inventory/issuance/rm/components/rekap";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";

export const Route = createFileRoute("/(application)/inventory/issuance/rm/rekap/")({
    validateSearch: (search) => {
        const now = new Date();
        return QueryRMIssuanceRekapSchema.parse({
            year: now.getFullYear(),
            month: now.getMonth() + 1,
            ...search,
        });
    },
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.rmIssuanceRead),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(rmIssuanceQueries.rekap(deps.search)),
    component: () => (
        <IssuanceShell>
            <RMIssuanceRekap />
        </IssuanceShell>
    ),
    pendingComponent: RekapPending,
    errorComponent: RekapError,
});

function RekapPending() {
    return (
        <IssuanceShell>
            <div className="flex flex-col gap-5">
                <div className="h-4 w-40 bg-slate-100 rounded animate-pulse" />
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="p-6"><TableSkeleton /></CardContent>
                </Card>
            </div>
        </IssuanceShell>
    );
}

function RekapError({ error }: { error: unknown }) {
    const message = error instanceof ApiClientError ? error.message : "Gagal memuat data rekap pengeluaran RM";
    return (
        <IssuanceShell>
            <div className="flex flex-col items-center justify-center gap-3 py-24">
                <AlertTriangle className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-bold text-foreground">{message}</p>
                <Button asChild variant="outline" size="sm">
                    <Link to="/inventory/issuance/rm" search={{ page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" }}>
                        Kembali ke Daftar
                    </Link>
                </Button>
            </div>
        </IssuanceShell>
    );
}
