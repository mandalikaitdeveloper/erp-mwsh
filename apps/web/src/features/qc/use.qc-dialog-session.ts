import { useCallback, useEffect, useRef } from "react";

// A QC dialog session starts when the dialog opens and ends when it closes or unmounts.
// Call the returned function when a request starts; the result tells if that session is still open.
// A late response must not close or mark a dialog that the officer opened after the request.
export function useQCDialogSession(open: boolean): () => () => boolean {
  const session = useRef(0);
  // The cleanup runs on each change of open and on unmount, so each one ends the current session.
  useEffect(() => () => {
    session.current += 1;
  }, [open]);
  return useCallback(() => {
    const started = session.current;
    return () => session.current === started;
  }, []);
}
