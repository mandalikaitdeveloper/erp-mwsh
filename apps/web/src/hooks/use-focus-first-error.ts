import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

// No `:not(:disabled)` here: jsdom loses the document order of a selector list with it (L646).
const CANDIDATES = "[aria-invalid=true], [data-field-error], [role=combobox]";

/** A control with an error. SelectForm sets no aria-invalid: its error text stands beside the trigger. */
const isRefused = (element: HTMLElement): boolean =>
  element.matches("[aria-invalid=true], [data-field-error]") || element.parentElement?.querySelector(":scope > [role=alert]") != null;

/** The target of the focus, or "wait" while the only control with an error is disabled, such as a select that loads its options. */
function firstError(form: HTMLElement): HTMLElement | "wait" | null {
  const refused = [...form.querySelectorAll<HTMLElement>(CANDIDATES)].filter(isRefused);
  return refused.find((element) => !element.matches(":disabled")) ?? form.querySelector<HTMLElement>("[data-form-error]") ?? (refused.length > 0 ? "wait" : null);
}

/**
 * DS-O04: after a refused save, the first field with an error gets the focus, in reading order, else the message of the form
 * (`data-form-error`, set by QCFormError). A control without aria-invalid, such as a file button, marks itself with
 * `data-field-error`. The form sets `shouldFocusError: false`, so react-hook-form does not move the focus again.
 *
 * Put the returned ref on any element of the form, and call the function after the errors are set. The focus moves in an effect
 * after the render that shows them. `locked` holds it while the fields are disabled, because they take no focus then (L590), and
 * while another dialog holds the focus. A form that stays mounted passes `open`: a waiting request ends with the dialog.
 * `onNoTarget` runs when no element of the form shows an error, so a refused save never ends without a reply.
 */
export function useFocusFirstError<T extends HTMLElement>(locked = false, open = true, onNoTarget?: () => void): [within: RefObject<T | null>, focusFirstError: () => void] {
  const within = useRef<T>(null);
  const [requests, setRequests] = useState(0);
  const handled = useRef(0);
  // No dependency list: a waiting request looks again after each render. A closed dialog has no form, so its request ends.
  useEffect(() => {
    if (requests === handled.current) return;
    const form = open ? within.current?.closest("form") : null;
    if (form) {
      const target = locked ? "wait" : firstError(form);
      if (target === "wait") return;
      if (target) target.focus();
      else onNoTarget?.();
    }
    handled.current = requests;
  });
  return [within, useCallback(() => setRequests((count) => count + 1), [])];
}
