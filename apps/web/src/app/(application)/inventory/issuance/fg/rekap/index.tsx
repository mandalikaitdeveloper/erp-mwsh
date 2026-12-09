import { createFileRoute, Link } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { AlertTriangle } from "lucide-react";
import { QueryFGIssuanceRekapSchema } from "@erp/shared/inventory/issuance/fg/issuance.schema";
import { issuanceQueries } from "@/features/inventory/issuance/fg/issuance.queries";
import { IssuanceRekap } from "@/features/inventory/issuance/fg/components/rekap";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/inventory/issuance/fg/rekap/")({
    validateSearch: (search) => {
        const now = new Date();
        return parseListSearch(QueryFGIssuanceRekapSchema, search, { defaults: { year: now.getFullYear(), month: now.getMonth() + 1 } });
    },
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.fgIssuanceRead),
    loader: ({ context, deps }) => {
        startQuery(context.queryClient, issuanceQueries.rekap(deps.search));
    },
    component: () => (
        <IssuanceShell>
            <IssuanceRekap />
        </IssuanceShell>
    ),
    errorComponent: RekapError,
});

function RekapError({ error }: { error: unknown }) {
    const message = error instanceof ApiClientError ? error.message : "Gagal memuat data rekap pengeluaran";
    return (
        <IssuanceShell>
            <div className="flex flex-col items-center justify-center gap-3 py-24">
                <AlertTriangle className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-bold text-foreground">{message}</p>
                <Button asChild variant="outline" size="sm">
                    <Link to="/inventory/issuance/fg" search={{ page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" }}>
                        Kembali ke Daftar
                    </Link>
                </Button>
            </div>
        </IssuanceShell>
    );
}
