import { Button } from "@/components/ui/button";

/** A stored draft or open entries of another quality check (full-inspection BR20). */
const DRAFT_NOT_USED = "Isian dari cek sebelumnya tidak dipakai.";
/** The storage of this device gave no answer (full-inspection BR20). */
const DRAFT_READ_FAILED = "Isian terakhir gagal dimuat. Form dibuka kosong.";

const textStyle = "rounded-md border px-3 py-2 text-sm";
/** Why the form starts without the entries of an earlier visit (full-inspection ui.md → States). */
export function LotDraftMessage({ unused = false, failed }: { unused?: boolean; failed: boolean }) {
  if (failed) return <p role="status" className={`${textStyle} border-warning/40`}>{DRAFT_READ_FAILED}</p>;
  return unused ? <p role="status" className={`${textStyle} border-info/25 bg-info/10 text-info`}>{DRAFT_NOT_USED}</p> : null;
}

/** The form shows the entries of an earlier visit (final-decision BR21). */
export function LotDraftNotice({ onRestart }: { onRestart: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-info/25 bg-info/10 px-3 py-2 text-sm text-info">
      Isian terakhir dipulihkan.
      <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={onRestart}>Mulai dari awal</Button>
    </div>
  );
}
