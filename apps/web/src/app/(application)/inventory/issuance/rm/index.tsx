import { createFileRoute } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import type { jotaiStore } from "@/lib/store";
import { AlertTriangle } from "lucide-react";
import { rmIssuanceQueries } from "@/features/inventory/issuance/rm/issuance.queries";
import { rmIssuanceEnabledAtom } from "@/features/auth/auth.store";
import { QueryRMIssuanceSchema, type QueryRMIssuanceDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { RMIssuanceList } from "@/features/inventory/issuance/rm/components";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { startQuery } from "@/lib/loader-prefetch";

type Store = typeof jotaiStore;

export function guardRMIssuanceRoute(store: Store): void {
  requirePermission(store, PERMISSIONS.inventory.rmIssuanceRead);
}

/** Starts the list only while RM Issuance is enabled and never waits for it; the info page needs no query (BR4, AC12). */
export function loadRMIssuanceList(
  context: { store: Store; queryClient: QueryClient },
  search: QueryRMIssuanceDTO,
): void {
  if (!context.store.get(rmIssuanceEnabledAtom)) return;
  startQuery(context.queryClient, rmIssuanceQueries.list(search));
}

export const Route = createFileRoute("/(application)/inventory/issuance/rm/")({
  validateSearch: (search) => QueryRMIssuanceSchema.parse(search),
  loaderDeps: ({ search }) => ({ search }),
  beforeLoad: ({ context }) => guardRMIssuanceRoute(context.store),
  loader: ({ context, deps }) => loadRMIssuanceList(context, deps.search),
  component: () => (
    <IssuanceShell>
      <RMIssuanceList />
    </IssuanceShell>
  ),
  errorComponent: RMIssuanceError,
});

function RMIssuanceError({ error }: { error: unknown }) {
  const message = error instanceof ApiClientError ? error.message : "Gagal memuat data pengeluaran RM";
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
