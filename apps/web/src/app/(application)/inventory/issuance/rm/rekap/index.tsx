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
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";

type Store = typeof jotaiStore;

export function guardRMIssuanceRekapRoute(store: Store): void {
    requirePermission(store, PERMISSIONS.inventory.rmIssuanceRead);
}

/** Prefetches the rekap only while RM Issuance is enabled; the info page needs no query (BR4, AC12). */
export async function loadRMIssuanceRekap(
    context: { store: Store; queryClient: QueryClient },
    search: QueryRMIssuanceRekapDTO,
): Promise<void> {
    if (!context.store.get(rmIssuanceEnabledAtom)) return;
    await context.queryClient.query({ ...rmIssuanceQueries.rekap(search), staleTime: "static" });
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
    pendingComponent: RekapPending,
    errorComponent: RekapError,
});

function RekapPending() {
    return (
        <IssuanceShell>
            <div className="flex flex-col gap-5">
                <div className="h-4 w-40 bg-muted rounded animate-pulse" />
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
