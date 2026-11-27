import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import type { ItemPanelGuard } from "../use-item-panel-guard";

interface ItemPanelGuardDialogsProps {
  guard: ItemPanelGuard;
  /** Names the unsaved field, for example "Status baru". */
  discardDescription: string;
}

/** The two questions of an item side panel with changed data (DS-O05): close and in-app navigation. */
export function ItemPanelGuardDialogs({ guard, discardDescription }: ItemPanelGuardDialogsProps) {
  return (
    <>
      <ConfirmDialog
        open={guard.discard.open}
        onOpenChange={guard.discard.onOpenChange}
        title="Buang perubahan?"
        description={discardDescription}
        confirmLabel="Buang"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={guard.discard.onConfirm}
      />
      <ConfirmDialog
        open={guard.leave.open}
        onOpenChange={guard.leave.onOpenChange}
        title="Perubahan belum disimpan"
        description="Tinggalkan halaman tanpa menyimpan?"
        confirmLabel="Tinggalkan"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={guard.leave.onConfirm}
      />
    </>
  );
}
