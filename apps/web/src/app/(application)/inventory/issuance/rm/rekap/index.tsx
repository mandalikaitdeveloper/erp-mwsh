import { createFileRoute, Link } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { AlertTriangle } from "lucide-react";
import { QueryRMIssuanceRekapSchema } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { RMIssuanceRekap } from "@/features/inventory/issuance/rm/components/rekap";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { guardRMIssuanceRekapRoute, loadRMIssuanceRekap } from "@/features/inventory/issuance/issuance-route-guards";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";

export const Route = createFileRoute("/(application)/inventory/issuance/rm/rekap/")({
    validateSearch: (search) => {
        const now = new Date();
        return parseListSearch(QueryRMIssuanceRekapSchema, search, { defaults: { year: now.getFullYear(), month: now.getMonth() + 1 } });
    },
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => guardRMIssuanceRekapRoute(context.store),
    loader: ({ context, deps }) => loadRMIssuanceRekap(context, deps.search),
    component: () => (
        <IssuanceShell>
            <RMIssuanceRekap />
        </IssuanceShell>
    ),
    errorComponent: RekapError,
});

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
