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
        shouldBlockFn: () => dirtyRef.current && !allowRef.current,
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
