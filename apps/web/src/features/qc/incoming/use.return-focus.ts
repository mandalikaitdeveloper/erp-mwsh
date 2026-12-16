import { useLayoutEffect, useRef } from "react";

/**
 * Gives the focus back to the element that had it before a controlled dialog opened. Radix returns it to a DialogTrigger
 * only. Pass the result as `onCloseAutoFocus`. A dialog on top of another dialog leaves the rest to that dialog.
 */
export function useReturnFocus(open: boolean): (event: Event) => void {
  const opener = useOpener(open);
  return (event) => {
    event.preventDefault();
    if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
  };
}

/** As `useReturnFocus`, for a dialog that opens from the page: without its opener the page title gets the focus. */
export function useReturnFocusToPage(open: boolean): (event: Event) => void {
  const opener = useOpener(open);
  return (event) => {
    event.preventDefault();
    focusOpenerOrTitle(opener.current);
  };
}

function useOpener(open: boolean) {
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement;
  }, [open]);
  return opener;
}

/** The opener can be gone or disabled after a save, for example "Hitung Kuantitas" after the last count. */
export function focusOpenerOrTitle(opener: Element | null) {
  if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
    opener.focus();
    if (document.activeElement === opener) return;
  }
  const title = document.querySelector("h1");
  if (!title) return;
  title.tabIndex = -1;
  title.focus();
}
