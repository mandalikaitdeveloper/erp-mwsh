import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
  DISCARD_CANCEL_LABEL, DISCARD_CONFIRM_LABEL, DISCARD_TITLE, UNCERTAIN_CLOSE_DESCRIPTION, UNCERTAIN_CLOSE_TITLE,
} from "../item-messages";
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
        title={DISCARD_TITLE}
        description={discardDescription}
        confirmLabel={DISCARD_CONFIRM_LABEL}
        cancelLabel={DISCARD_CANCEL_LABEL}
        variant="destructive"
        onConfirm={guard.discard.onConfirm}
      />
      <ConfirmDialog
        open={guard.leave.open}
        onOpenChange={guard.leave.onOpenChange}
        title={DISCARD_TITLE}
        description={discardDescription}
        confirmLabel={DISCARD_CONFIRM_LABEL}
        cancelLabel={DISCARD_CANCEL_LABEL}
        variant="destructive"
        onConfirm={guard.leave.onConfirm}
      />
    </>
  );
}
