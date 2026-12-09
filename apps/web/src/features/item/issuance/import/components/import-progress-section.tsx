import { Link } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { RM_IMPORT_CANCELLED_MESSAGE, RM_ISSUANCE_DISABLED_CODE } from "@/features/auth/rm-issuance-mode";
import type { ResponseItemIssuanceImportStatusDTO } from "@erp/shared/item/issuance/import/import.schema";
import { ISSUANCE_LIST_SEARCH } from "@/features/item/issuance/components/issuance-labels";
import type { ItemIssuanceType } from "@/features/item/issuance/issuance.service";
import { importProgressPercent, importResultMessage } from "../import-view";

interface ImportProgressSectionProps {
  type: ItemIssuanceType;
  status: ResponseItemIssuanceImportStatusDTO;
}

/** Step 3 of the import page: progress, the counts of the job, its warnings, and the completion message (AC15). */
export function ImportProgressSection({ type, status }: ImportProgressSectionProps) {
  const percent = importProgressPercent(status.processed, status.total);

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">3. Jalankan</h2>
      <Progress value={percent} aria-label="Progres import" aria-valuemin={0} aria-valuemax={100} />
      <dl aria-live="polite" className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-5">
        <ProgressItem label="Diproses" value={`${status.processed} dari ${status.total}`} />
        <ProgressItem label="Ditulis" value={String(status.written)} />
        <ProgressItem label="Dilewati: terkunci" value={String(status.skipped_locked)} />
        <ProgressItem label="Tanpa perubahan" value={String(status.unchanged)} />
        <ProgressItem label="Gagal" value={String(status.failed)} />
      </dl>
      {status.warnings.length > 0 && (
        <ul aria-label="Peringatan Import" className="grid gap-1 text-sm text-warning">
          {status.warnings.map((warning, index) => (
            <li key={`${warning.row}-${warning.channel_code}-${index}`}>
              {`Baris ${warning.row} · ${warning.sku} · ${warning.channel_code}: ${warning.message}`}
            </li>
          ))}
        </ul>
      )}
      {status.state === "completed" && (
        <Alert>
          <AlertDescription>
            <p>{importResultMessage(status)}</p>
            <Button variant="outline" size="sm" asChild>
              {type === "fg"
                ? <Link to="/item/issuance/fg" search={ISSUANCE_LIST_SEARCH}>Kembali ke Daftar</Link>
                : <Link to="/item/issuance/rm" search={ISSUANCE_LIST_SEARCH}>Kembali ke Daftar</Link>}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {status.state === "failed" && (
        // BR3, AC9: the worker rejected the job because FG Forecast turned active; the code, not the reason text, picks the message.
        <p role="alert" className="text-sm text-destructive">
          {status.failed_code === RM_ISSUANCE_DISABLED_CODE
            ? RM_IMPORT_CANCELLED_MESSAGE
            : status.failed_reason ?? "Import gagal. Periksa file lalu unggah lagi."}
        </p>
      )}
    </section>
  );
}

function ProgressItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}
