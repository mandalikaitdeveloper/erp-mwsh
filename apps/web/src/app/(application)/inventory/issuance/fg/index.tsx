import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { AlertTriangle } from "lucide-react";
import { QueryFGIssuanceSchema } from "@erp/shared/inventory/issuance/fg/issuance.schema";
import { issuanceQueries } from "@/features/inventory/issuance/fg/issuance.queries";
import { guardFGIssuanceRoute } from "@/features/inventory/issuance/issuance-route-guards";
import { IssuanceShell } from "@/features/inventory/issuance/components/issuance-shell";
import { IssuanceList } from "@/features/inventory/issuance/fg/components";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { startQuery } from "@/lib/loader-prefetch";

export const Route = createFileRoute("/(application)/inventory/issuance/fg/")({
  validateSearch: (search) => parseListSearch(QueryFGIssuanceSchema, search),
  loaderDeps: ({ search }) => ({ search }),
  beforeLoad: ({ context }) => guardFGIssuanceRoute(context.store),
  loader: ({ context, deps }) => {
    startQuery(context.queryClient, issuanceQueries.list(deps.search));
  },
  component: () => (
    <IssuanceShell>
      <IssuanceList />
    </IssuanceShell>
  ),
  errorComponent: FGIssuanceError,
});

function FGIssuanceError({ error }: { error: unknown }) {
  const message = error instanceof ApiClientError ? error.message : "Gagal memuat data pengeluaran FG";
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
