import { useEffect, useRef, useState } from "react";
import { useDebounce } from "@/shared/hooks";

/**
 * A search box backed by one URL key. Typing is debounced into `commit`; a URL change from outside
 * (back button, shortcut link) replaces the text. The empty text commits `undefined`.
 */
export function useCommittedSearch(urlValue: string | undefined, commit: (value: string | undefined) => void, delayMs = 500) {
    const [text, setText] = useState(urlValue ?? "");
    const debounced = useDebounce(text, delayMs);
    const lastCommitted = useRef(urlValue);

    useEffect(() => {
        const next = debounced || undefined;
        if (next !== lastCommitted.current) {
            lastCommitted.current = next;
            commit(next);
        }
    }, [debounced, commit]);

    useEffect(() => {
        if (urlValue !== lastCommitted.current) {
            lastCommitted.current = urlValue;
            setText(urlValue ?? "");
        }
    }, [urlValue]);

    return [text, setText] as const;
}
