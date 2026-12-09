import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import type { ItemIssuanceType } from "@/features/item/issuance/issuance.service";
import { ISSUANCE_PERMS } from "@/features/item/issuance/components/issuance-labels";

interface ImportExecuteSectionProps {
  type: ItemIssuanceType;
  canExecute: boolean;
  pending: boolean;
  onExecute: () => void;
}

/** The one primary action of the import page: "Jalankan Import" runs only from the preview (ui.md, DS-F05). */
export function ImportExecuteSection({ type, canExecute, pending, onExecute }: ImportExecuteSectionProps) {
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4">
      <Can perm={ISSUANCE_PERMS[type].import}>
        <Button type="button" disabled={!canExecute || pending} onClick={onExecute}>
          {pending ? "Menjalankan..." : "Jalankan Import"}
        </Button>
      </Can>
      {!canExecute && <p className="text-sm text-muted-foreground">Tidak ada entry valid untuk dijalankan.</p>}
    </section>
  );
}
