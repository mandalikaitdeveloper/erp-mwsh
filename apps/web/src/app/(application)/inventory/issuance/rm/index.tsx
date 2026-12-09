import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { AlertTriangle } from "lucide-react";
import { QueryRMIssuanceSchema } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { RMIssuanceList } from "@/features/inventory/issuance/rm/components";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { guardRMIssuanceRoute, loadRMIssuanceList } from "@/features/inventory/issuance/issuance-route-guards";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";

export const Route = createFileRoute("/(application)/inventory/issuance/rm/")({
  validateSearch: (search) => parseListSearch(QueryRMIssuanceSchema, search),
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
