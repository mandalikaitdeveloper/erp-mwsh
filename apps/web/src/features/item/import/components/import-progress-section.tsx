import { Link } from "@tanstack/react-router";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { ItemImportStatusDTO } from "@erp/shared/item/import/import.schema";
import { validateItemListSearch } from "@/features/item/item-search";
import type { ItemListType } from "@/features/item/components/item-labels";
import { importProgressPercent } from "../import-view";

interface ImportProgressSectionProps {
  type: ItemListType;
  status: ItemImportStatusDTO;
}

/** Step 3 of the import page: the counts of the job from the status DTO (AC12) and its completion message. */
export function ImportProgressSection({ type, status }: ImportProgressSectionProps) {
  const percent = importProgressPercent(status.processed, status.total);

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">3. Jalankan</h2>
      <Progress value={percent} aria-label="Progres import" aria-valuemin={0} aria-valuemax={100} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-5">
        <ProgressItem label="Diproses" value={`${status.processed} dari ${status.total}`} />
        <ProgressItem label="Dibuat" value={String(status.created)} />
        <ProgressItem label="Diperbarui" value={String(status.updated)} />
        <ProgressItem label="Dipulihkan" value={String(status.restored)} />
        <ProgressItem label="Gagal" value={String(status.failed)} />
      </dl>
      {status.state === "completed" && (
        <Alert>
          <AlertDescription>
            <p>{`Import selesai. ${status.created} dibuat, ${status.updated} diperbarui, ${status.restored} dipulihkan, ${status.failed} gagal.`}</p>
            {status.failed > 0 && <p>Baris yang gagal tetap ada di Pratinjau dengan keterangannya.</p>}
            <Button variant="outline" size="sm" asChild>
              <Link to={type === "fg" ? "/item/fg" : "/item/rm"} search={validateItemListSearch({})}>Kembali ke Daftar</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {status.state === "failed" && (
        <p role="alert" className="text-sm text-destructive">{status.failed_reason ?? "Import gagal. Periksa file lalu unggah lagi."}</p>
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
