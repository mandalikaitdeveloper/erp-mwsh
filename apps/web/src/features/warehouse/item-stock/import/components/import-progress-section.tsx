import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Progress } from "@/components/ui/progress";
import { importProgressPercent } from "../import-view";

export function ImportProgressSection({ status }: { status: ResponseItemStockImportStatusDTO }) {
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4" aria-live="polite">
      <h2 className="font-semibold">3. Jalankan</h2>
      <Progress value={importProgressPercent(status.processed, status.total)} aria-label="Progres import" />
      <p>{status.state}</p>
      <p>{status.processed} dari {status.total}</p>
      <p>{status.posted} diposting, {status.skipped} dilewati, {status.failed} gagal.</p>
    </section>
  );
}
