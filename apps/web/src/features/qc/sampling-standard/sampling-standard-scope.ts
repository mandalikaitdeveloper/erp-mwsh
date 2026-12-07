import type { QueryClient } from "@tanstack/react-query";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { actAsGenerationAtom, actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { jotaiStore } from "@/lib/store";
import { samplingStandardKeys } from "./sampling-standard.queries";

/** Retire every cached sampling standard read when the session or its grants change (FS01), also with the page closed. */
export function watchSamplingStandardScope(client: QueryClient, store: typeof jotaiStore): () => void {
    let scope = authScopeFromStore(store);
    const changed = () => {
        const next = authScopeFromStore(store);
        if (next === scope) return;
        scope = next;
        const outgoing = { queryKey: samplingStandardKeys.all };
        void client.cancelQueries(outgoing);
        client.removeQueries(outgoing);
    };
    const unsubscribes = [currentUserAtom, actAsTokenAtom, actAsGenerationAtom].map((atom) => store.sub(atom, changed));
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
}
