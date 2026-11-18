import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { actAsGenerationAtom, actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import type { jotaiStore } from "@/lib/store";

/**
 * Authorization scope of the tracking cache. Tracking rows depend on the effective grants, so every query key carries
 * the scope of the identity that asked: account, own or act-as session, authorization generation (it rises on every
 * end of an act-as session and on logout), and a digest of the effective grants. No token is part of it. An empty
 * scope means no session: no tracking query may run.
 */
export type TrackingScopeInput = { user: AuthUser | null; actAsActive: boolean; generation: number };

// Small stable digest (djb2): a cache label, not a security primitive. The grants themselves never enter a key.
function digest(text: string): string {
    let hash = 5381;
    for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
    return (hash >>> 0).toString(36);
}

export function trackingAuthScope({ user, actAsActive, generation }: TrackingScopeInput): string {
    if (user === null) return "";
    const grants = [...(user.permissions ?? [])].sort().join(",");
    const grantDigest = digest(`${user.role}|${user.is_system === true ? "system" : "staff"}|${grants}`);
    return `${user.id}.${actAsActive ? "as" : "own"}.${generation}.${grantDigest}`;
}

export function trackingAuthScopeFromStore(store: typeof jotaiStore): string {
    return trackingAuthScope({
        user: store.get(currentUserAtom),
        actAsActive: store.get(actAsTokenAtom) !== null,
        generation: store.get(actAsGenerationAtom),
    });
}

/** Scope of the current effective identity. Re-renders the caller when the account, act-as state or grants change. */
export function useTrackingAuthScope(): string {
    const user = useAtomValue(currentUserAtom);
    const actAsActive = useAtomValue(actAsTokenAtom) !== null;
    const generation = useAtomValue(actAsGenerationAtom);
    return trackingAuthScope({ user, actAsActive, generation });
}

const ROOT = "purchase-tracking";

/**
 * Drops every tracking query that belongs to another scope. Mount it once in the tracking layout. A request that
 * started under an older identity may still finish; it can only write under its own scope, which no reader uses,
 * and this cleanup removes it. It does not run for the empty scope.
 */
export function useTrackingScopeCleanup(): void {
    const queryClient = useQueryClient();
    const scope = useTrackingAuthScope();
    useEffect(() => {
        const removeOtherScopes = () =>
            queryClient.removeQueries({ queryKey: [ROOT], predicate: (query) => query.queryKey[1] !== scope });
        removeOtherScopes();
        // A late response of an earlier identity can still land after the first cleanup.
        return queryClient.getQueryCache().subscribe((event) => {
            if (event.type === "added" || event.type === "updated") {
                if (event.query.queryKey[0] === ROOT && event.query.queryKey[1] !== scope) removeOtherScopes();
            }
        });
    }, [queryClient, scope]);
}
