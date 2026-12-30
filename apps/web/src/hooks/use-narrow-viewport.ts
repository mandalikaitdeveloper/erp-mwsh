import { useSyncExternalStore } from "react";

function subscribeToViewport(notify: () => void) {
    window.addEventListener("resize", notify);
    return () => window.removeEventListener("resize", notify);
}

/** Match the lg table breakpoint and render the same first layout during hydration. */
export function useNarrowViewport() {
    return useSyncExternalStore(subscribeToViewport, () => window.innerWidth < 1024, () => false);
}
