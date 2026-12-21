import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { cn, formatNumber } from "@/lib/utils";
import { QCEmpty, QCError } from "@/features/qc/components/qc-ui";

type ListPanelProps = {
  /** "lot" or "penyerahan": what the count counts. */
  noun: string;
  query: { data?: { total: number; items: unknown[] }; isLoading: boolean; isFetching: boolean; isError: boolean; refetch: () => unknown };
  failed: string;
  empty: { title: string; hint?: string };
  onFirstPage: () => void;
  /** The selected rows and what can be done with them. */
  selection?: { count: number; message: string | null; actions: ReactNode };
  children: ReactNode;
};

/** The toolbar and the states of one list. A page that became empty after a save leads back to the first one. */
export function ListPanel({ noun, query, failed, empty, onFirstPage, selection, children }: ListPanelProps) {
  const total = query.data?.total ?? 0;
  const rows = query.data?.items.length ?? 0;
  return (
    <Card className="rounded-md border-border shadow-none">
      <CardContent className="flex flex-col gap-3 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p aria-live="polite" className="text-sm font-bold tabular-nums text-foreground">
            {query.data && !query.isError && `${formatNumber(total)} ${noun}`}{selection && selection.count > 0 && ` · ${formatNumber(selection.count)} dipilih`}
            {selection?.message && <span className="block text-xs font-normal text-muted-foreground">{selection.message}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            {selection?.actions}
            <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={query.isFetching} onClick={() => void query.refetch()}>
              <RefreshCw className={cn("size-3.5", query.isFetching && "motion-safe:animate-spin")} aria-hidden /> Muat Ulang
            </Button>
          </div>
        </div>
        {query.isLoading ? <TableSkeleton /> : query.isError ? <QCError message={failed} onRetry={() => void query.refetch()} /> : rows > 0 ? children : total > 0 ? (
          <div className="flex flex-col items-center">
            <QCEmpty title="Halaman ini kosong." />
            <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={onFirstPage}>Ke Halaman Pertama</Button>
          </div>
        ) : <QCEmpty {...empty} />}
      </CardContent>
    </Card>
  );
}
