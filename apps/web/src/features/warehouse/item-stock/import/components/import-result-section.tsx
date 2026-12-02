import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { importResultMessage } from "../import-view";

export function ImportResultSection({ status }: { status: ResponseItemStockImportStatusDTO }) {
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="font-semibold">4. Hasil</h2>
      {status.state === "FAILED" && (
        <Alert variant="destructive"><AlertTitle>Import gagal</AlertTitle>
          <AlertDescription>{status.failed_reason}</AlertDescription></Alert>
      )}
      <p>{status.state === "FAILED"
        ? `${status.posted} diposting, ${status.skipped} dilewati, ${status.failed} gagal.`
        : importResultMessage(status)}</p>
      <p>Alasan pergerakan: Impor saldo awal</p>
      {status.rows.map((row) => (
        <div key={row.row_number} className="text-sm">
          <span>Baris {row.row_number} · {row.sku} · {row.result}</span>
          <p>{row.message}</p>
        </div>
      ))}
    </section>
  );
}
