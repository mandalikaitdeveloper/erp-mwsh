import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import type { QueryClient } from "@tanstack/react-query";
import type { jotaiStore } from "@/lib/store";
import { QueryRMIssuanceRekapSchema, type QueryRMIssuanceRekapDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { rmIssuanceQueries } from "@/features/inventory/issuance/rm/issuance.queries";
import { rmIssuanceEnabledAtom } from "@/features/auth/auth.store";
import { RMIssuanceRekap } from "@/features/inventory/issuance/rm/components/rekap";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { startQuery } from "@/lib/loader-prefetch";

type Store = typeof jotaiStore;

export function guardRMIssuanceRekapRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.rmIssuanceRead);
}

/** Starts the rekap only while RM Issuance is enabled and never waits for it; the info page needs no query (BR4, AC12). */
export function loadRMIssuanceRekap(
    context: { store: Store; queryClient: QueryClient },
    search: QueryRMIssuanceRekapDTO,
): void {
    if (!context.store.get(rmIssuanceEnabledAtom)) return;
    startQuery(context.queryClient, rmIssuanceQueries.rekap(search));
}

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
