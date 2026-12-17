import { Button } from "@/components/ui/button";

/** The form shows the entries of an earlier visit (final-decision BR21). */
export function LotDraftNotice({ onRestart }: { onRestart: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-info/25 bg-info/10 px-3 py-2 text-sm text-info">
      Isian terakhir dipulihkan.
      <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={onRestart}>Mulai dari awal</Button>
    </div>
  );
}
