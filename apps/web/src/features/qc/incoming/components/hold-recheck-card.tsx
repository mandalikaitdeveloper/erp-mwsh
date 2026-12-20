import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "Cek lagi" of a held lot: only this opens the next check (final-decision BR34). `example`: when QC uses it. */
export function HoldRecheckCard({ checkNumber, example, disabled, onStart }: { checkNumber: number; example: string; disabled: boolean; onStart: () => void }) {
  return (
    <section aria-labelledby="hold-recheck" className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 id="hold-recheck" className="text-sm font-semibold text-foreground">Cek lagi</h3>
        <p className="text-xs text-muted-foreground">{example} Hasil cek baru menggantikan hasil Hold.</p>
      </div>
      <Button type="button" variant="outline" size="sm" className="shrink-0 max-sm:h-11" disabled={disabled} onClick={onStart}>
        <RotateCcw className="size-3.5" aria-hidden /> Mulai Cek {checkNumber}
      </Button>
    </section>
  );
}

/** What a user without the release key reads in the follow-up of a HOLD (final-decision BR36). */
export function ReleaseKeyNotice() {
  return (
    <p role="status" className="rounded-md border border-warning/40 px-3 py-2.5 text-sm">
      <strong>Menunggu keputusan rilis.</strong> Release atau penolakan lot hanya bisa disimpan oleh Kepala QC atau pengguna dengan hak akses rilis.
    </p>
  );
}
