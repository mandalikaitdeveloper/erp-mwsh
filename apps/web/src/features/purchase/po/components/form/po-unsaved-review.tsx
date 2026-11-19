import { Button } from "@/components/ui/button";
import type { DraftDifference } from "./po-draft-diff";

/**
 * After a stale-version reload the form shows the saved draft. This panel keeps the buyer's unsaved edits in view,
 * so they can apply them again or drop them. It is a region, not an alert: the conflict notice owns the alert role.
 */
type PoUnsavedReviewProps = {
    differences: readonly DraftDifference[];
    onKeepMine: () => void;
    onDiscard: () => void;
};

export function PoUnsavedReview({ differences, onKeepMine, onDiscard }: PoUnsavedReviewProps) {
    if (differences.length === 0) return null;
    return (
        <section aria-label="Perubahan Anda yang belum tersimpan" className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3 text-xs">
            <p className="font-semibold text-foreground">Perubahan Anda yang belum tersimpan</p>
            <ul className="flex flex-col gap-2">
                {differences.map((row, index) => (
                    <li key={`${row.label}:${index}`} className="grid gap-0.5">
                        <span className="font-bold">{row.label}</span>
                        <span className="text-muted-foreground">Anda: {row.mine}</span>
                        <span className="text-muted-foreground">Tersimpan: {row.saved}</span>
                    </li>
                ))}
            </ul>
            <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={onKeepMine}>Pakai perubahan saya</Button>
                <Button type="button" size="sm" variant="ghost" onClick={onDiscard}>Buang perubahan saya</Button>
            </div>
        </section>
    );
}
