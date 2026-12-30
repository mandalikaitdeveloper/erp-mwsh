import { useRef } from "react";
import { useBlocker } from "@tanstack/react-router";

/**
 * Warn before the buyer leaves a form with unsaved edits, by route change and by page unload.
 * `allowLeave` lifts the guard for our own navigation right after a save.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
    const dirtyRef = useRef(dirty);
    dirtyRef.current = dirty;
    const allowRef = useRef(false);
    const blocker = useBlocker({
        shouldBlockFn: (transition) => {
            if (!dirtyRef.current || allowRef.current) return false;
            // A history sheet adds the same PO URL. Both history directions keep the mounted form.
            if (transition?.action !== "BACK" && transition?.action !== "FORWARD") return true;
            const { current, next } = transition;
            return current.pathname !== next.pathname || JSON.stringify(current.search) !== JSON.stringify(next.search);
        },
        enableBeforeUnload: () => dirtyRef.current && !allowRef.current,
        withResolver: true,
    });
    return {
        blocked: blocker.status === "blocked",
        proceed: () => blocker.proceed?.(),
        stay: () => blocker.reset?.(),
        allowLeave: () => { allowRef.current = true; },
    };
}
