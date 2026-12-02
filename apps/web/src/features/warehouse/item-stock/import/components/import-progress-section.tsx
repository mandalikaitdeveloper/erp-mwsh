import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Progress } from "@/components/ui/progress";
import { ITEM_STOCK_IMPORT_STATE_LABEL } from "../import.labels";
import { importProgressPercent } from "../import-view";

interface Props {
  status: ResponseItemStockImportStatusDTO;
}

/** Step 3 of the import page: the progress of the job while it is queued or running. */
export function ImportProgressSection({ status }: Props) {
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4" aria-live="polite">
      <h2 className="text-sm font-semibold text-foreground">3. Jalankan</h2>
      <Progress value={importProgressPercent(status.processed, status.total)} aria-label="Progres import" />
      <p>{ITEM_STOCK_IMPORT_STATE_LABEL[status.state]}</p>
      <p className="tabular-nums">{status.processed} dari {status.total}</p>
      <p className="tabular-nums">{status.posted} diposting, {status.skipped} dilewati, {status.failed} gagal.</p>
    </section>
  );
}
