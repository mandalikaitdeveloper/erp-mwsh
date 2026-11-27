import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { UNCERTAIN_CLOSE_DESCRIPTION, UNCERTAIN_CLOSE_TITLE } from "../item-messages";
import type { ItemPanelGuard } from "../use-item-panel-guard";

interface ItemUncertainCloseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Closes the panel after the user accepts the risk of a close with an uncertain save. */
  onConfirm: () => void;
}

/** The close question of an item side panel whose save outcome is uncertain (DS-M07). */
export function ItemUncertainCloseDialog({ open, onOpenChange, onConfirm }: ItemUncertainCloseDialogProps) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={UNCERTAIN_CLOSE_TITLE}
      description={UNCERTAIN_CLOSE_DESCRIPTION}
      confirmLabel="Tutup"
      cancelLabel="Batal"
      onConfirm={onConfirm}
    />
  );
}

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
