import { useState } from "react";
import { usePanelGuard } from "@/hooks/use-panel-guard";

type LotDialogGuardOptions = {
  /** The entries differ from the start values of the shown lot. */
  dirty: boolean;
  /** The answer of the last save was lost. The page keeps the attempt, so a close loses nothing (DS-M07). */
  uncertain: boolean;
  /** A save runs: a close and a lot change wait for its answer. */
  busy: boolean;
  onClose: () => void;
};

/**
 * The questions of a lot dialog before it drops entries: a close, a lot change, and a navigation (ui.md → D5, DS-O05).
 * Mount it while the dialog is open, so the router blocker ends with it.
 */
export function useLotDialogGuard({ dirty, uncertain, busy, onClose }: LotDialogGuardOptions) {
  const panel = usePanelGuard({ dirty: dirty || uncertain || busy, onClose });
  // A lot change keeps the dialog, so it has its own question: "Buang" of the panel lifts the blocker for good.
  const [lotChange, setLotChange] = useState<{ run: () => void } | null>(null);

  return {
    /** "Batal", "Tutup", Esc, the close button, and a click outside. */
    requestClose: () => { if (!busy) panel.requestClose(); },
    /** The lot select. An uncertain save keeps its lot until the status is known. */
    requestLot: (change: () => void) => {
      if (busy || uncertain) return;
      if (dirty) setLotChange({ run: change });
      else change();
    },
    discard: {
      uncertain,
      open: panel.discard.open || lotChange !== null,
      onOpenChange: (open: boolean) => {
        if (open) return;
        setLotChange(null);
        panel.discard.onOpenChange(false);
      },
      onConfirm: () => {
        if (!lotChange) return panel.discard.onConfirm();
        setLotChange(null);
        lotChange.run();
      },
    },
    /** A navigation while a save runs has no known result either. */
    leave: { ...panel.leave, uncertain: uncertain || busy },
  };
}
