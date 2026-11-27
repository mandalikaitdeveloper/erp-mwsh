import { useRef, useState } from "react";
import { useBlocker } from "@tanstack/react-router";

export interface ItemPanelGuardOptions {
  /** True when the panel holds changes that a close or a navigation would drop. */
  dirty: boolean;
  /** Closes the panel. It runs at once when nothing changed, or after "Buang". */
  onClose: () => void;
}

/**
 * The unsaved-changes guard of one item side panel (DS-O05). It covers the close ("Batal", Esc, outside
 * click) and in-app navigation or a tab close. Mount it inside the panel so the router blocker ends with it.
 */
export function useItemPanelGuard({ dirty, onClose }: ItemPanelGuardOptions) {
  const [askDiscard, setAskDiscard] = useState(false);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // Our own save or the user's "Buang" lifts the blocker for the next navigation only.
  const allowRef = useRef(false);

  const blocker = useBlocker({
    shouldBlockFn: () => dirtyRef.current && !allowRef.current,
    enableBeforeUnload: () => dirtyRef.current && !allowRef.current,
    withResolver: true,
  });

  function requestClose() {
    if (dirtyRef.current) {
      setAskDiscard(true);
      return;
    }
    onClose();
  }

  function discardAndClose() {
    allowRef.current = true;
    setAskDiscard(false);
    onClose();
  }

  function leavePage() {
    allowRef.current = true;
    blocker.proceed?.();
  }

  return {
    requestClose,
    /** Call before a save navigates away, so the guard does not ask again. */
    allowLeave: () => { allowRef.current = true; },
    discard: {
      open: askDiscard,
      onOpenChange: setAskDiscard,
      onConfirm: discardAndClose,
    },
    leave: {
      open: blocker.status === "blocked",
      onOpenChange: (open: boolean) => { if (!open) blocker.reset?.(); },
      onConfirm: leavePage,
    },
  };
}

export type ItemPanelGuard = ReturnType<typeof useItemPanelGuard>;
