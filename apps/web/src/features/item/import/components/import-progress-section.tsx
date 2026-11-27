import { Progress } from "@/components/ui/progress";
import type { ItemImportStatusDTO } from "@erp/shared/item/import/import.schema";
import { importProgressPercent } from "../import-view";

interface ImportProgressSectionProps {
  status: ItemImportStatusDTO;
}

/** Step 4 of the import page: the counts of the job from the status DTO (AC12). */
export function ImportProgressSection({ status }: ImportProgressSectionProps) {
  const percent = importProgressPercent(status.processed, status.total);

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">3. Progres</h2>
      {/* The shared Progress reads `value` only for the bar, so the ARIA value is set here. */}
      <Progress value={percent} aria-label="Progres import" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-5">
        <ProgressItem label="Diproses" value={`${status.processed} dari ${status.total}`} />
        <ProgressItem label="Dibuat" value={String(status.created)} />
        <ProgressItem label="Diperbarui" value={String(status.updated)} />
        <ProgressItem label="Dipulihkan" value={String(status.restored)} />
        <ProgressItem label="Gagal" value={String(status.failed)} />
      </dl>
      {status.state === "failed" && (
        <p role="alert" className="text-sm text-destructive">{status.failed_reason ?? "Import gagal."}</p>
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
