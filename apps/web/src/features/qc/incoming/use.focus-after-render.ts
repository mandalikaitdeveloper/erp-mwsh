import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Gives the focus to the target after the next render. The target may come back only with that render, for example the
 * add button of a full list after a row was removed.
 */
export function useFocusAfterRender<T extends HTMLElement>(): [target: RefObject<T | null>, focus: () => void] {
  const target = useRef<T>(null);
  const [requests, setRequests] = useState(0);
  useEffect(() => {
    if (requests > 0) target.current?.focus();
  }, [requests]);
  return [target, () => setRequests((count) => count + 1)];
}
