import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { RMIssuanceImport } from "@/features/inventory/issuance/rm/import/components";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { ApiClientError } from "@/lib/api";

export const Route = createFileRoute("/(application)/inventory/issuance/rm/import/")({
    beforeLoad: ({ context }) =>
        requirePermission(context.store, PERMISSIONS.inventory.rmIssuanceImport),
    component: () => (
        <IssuanceShell>
            <RMIssuanceImport />
        </IssuanceShell>
    ),
    pendingComponent: ImportPending,
    errorComponent: ImportError,
});

function ImportPending() {
    return (
        <IssuanceShell>
            <div className="flex flex-col gap-5 py-4">
                <div className="h-8 w-80 bg-slate-100 rounded animate-pulse" />
            </div>
        </IssuanceShell>
    );
}

function ImportError({ error }: { error: unknown }) {
    const message = error instanceof ApiClientError ? error.message : "Gagal memuat halaman import";
    return (
        <IssuanceShell>
            <div className="flex flex-col items-center justify-center gap-3 py-24">
                <AlertTriangle className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-bold text-foreground">{message}</p>
            </div>
        </IssuanceShell>
    );
}
