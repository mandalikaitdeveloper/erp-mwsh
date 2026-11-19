import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { actAsGenerationAtom, actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import type { jotaiStore } from "@/lib/store";

/**
 * Authorization scope of the tracking cache. Tracking rows depend on the effective grants, so every query key carries
 * the scope of the identity that asked: the account, whether an act-as session is active, the authorization generation
 * (it rises on every end of an act-as session and on logout), the role, the system flag and the exact effective
 * grants. Identifiers and grant names are not credentials, so they stay readable and exact: the scope is the JSON of
 * that tuple, which decodes without ambiguity and cannot collide. No token is part of it. An empty scope means no
 * session: no tracking query may run.
 */
export type TrackingScopeInput = { user: AuthUser | null; actAsActive: boolean; generation: number };

export function trackingAuthScope({ user, actAsActive, generation }: TrackingScopeInput): string {
    if (user === null) return "";
    const grants = [...(user.permissions ?? [])].sort();
    return JSON.stringify([user.id, actAsActive, generation, user.role, user.is_system === true, grants]);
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
 * Drops every tracking query that belongs to another scope. Mount it once in the tracking layout. It runs when the
 * scope the layout holds changes, and only removes queries of a scope other than the one it holds now. A request of an
 * earlier identity that finishes later writes to a query that is no longer in the cache, and no reader of the new
 * scope uses its key. The cleanup has no cache listener: a listener would compare against a scope captured in an older
 * render and could delete a query the new identity has just added. It does not run for the empty scope.
 */
export function useTrackingScopeCleanup(): void {
    const queryClient = useQueryClient();
    const scope = useTrackingAuthScope();
    useEffect(() => {
        clearOutgoingTrackingScopes(queryClient, scope);
    }, [queryClient, scope]);
}

/** Removes every tracking query (rows and access markers) that does not belong to `scope`; the incoming scope stays. */
export function clearOutgoingTrackingScopes(queryClient: QueryClient, scope: string): void {
    const otherScope = (query: { queryKey: readonly unknown[] }) => query.queryKey[1] !== scope;
    // Cancel first: an in-flight request of the earlier identity stops, then its rows leave the cache.
    void queryClient.cancelQueries({ queryKey: [ROOT], predicate: otherScope });
    queryClient.removeQueries({ queryKey: [ROOT], predicate: otherScope });
}

/**
 * Clears the outgoing tracking scope whenever the session identity changes, wherever the user is in the app. The layout
 * hook above only runs while a tracking screen is mounted; a sign-out, a new login or an act-as change on any other
 * screen would otherwise leave the rows and markers of the old identity in the cache indefinitely. Returns the unsubscribe.
 */
export function watchTrackingScope(queryClient: QueryClient, store: typeof jotaiStore): () => void {
    let last = trackingAuthScopeFromStore(store);
    const check = () => {
        const scope = trackingAuthScopeFromStore(store);
        if (scope === last) return;
        last = scope;
        clearOutgoingTrackingScopes(queryClient, scope);
    };
    const unsubscribes = [currentUserAtom, actAsTokenAtom, actAsGenerationAtom].map((atom) => store.sub(atom, check));
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
}
