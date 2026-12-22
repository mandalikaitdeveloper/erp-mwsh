import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

// No `:not(:disabled)` here: jsdom loses the document order of a selector list with it.
const CANDIDATES = "[aria-invalid=true], [data-field-error], [role=combobox]";

/** An enabled control with an error. SelectForm sets no aria-invalid: its error text stands beside the trigger. */
const isRefused = (element: HTMLElement): boolean => !element.matches(":disabled")
  && (element.matches("[aria-invalid=true], [data-field-error]") || element.parentElement?.querySelector(":scope > [role=alert]") != null);

const firstError = (form: HTMLElement): HTMLElement | null =>
  [...form.querySelectorAll<HTMLElement>(CANDIDATES)].find(isRefused) ?? form.querySelector<HTMLElement>("[data-form-error]");

/**
 * DS-O04: after a refused save, the first field with an error gets the focus, in reading order, else the message of the form
 * (`data-form-error`). A control without aria-invalid, such as a file button, marks itself with `data-field-error`.
 *
 * Put the returned ref on any element of the form, and call the function after the errors are set. The focus moves in an effect
 * after the render that shows them. `locked` holds it while the fields are disabled, because they take no focus then (L590).
 */
export function useFocusFirstError<T extends HTMLElement>(locked = false): [within: RefObject<T | null>, focusFirstError: () => void] {
  const within = useRef<T>(null);
  const [requests, setRequests] = useState(0);
  const handled = useRef(0);
  useEffect(() => {
    if (locked || requests === handled.current) return;
    handled.current = requests;
    const form = within.current?.closest("form");
    if (form) firstError(form)?.focus();
  }, [requests, locked]);
  return [within, useCallback(() => setRequests((count) => count + 1), [])];
}
