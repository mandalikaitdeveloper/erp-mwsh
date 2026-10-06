import type { QueryClient } from "@tanstack/react-query";
import type { createStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";

/** Evict protected archives on every identity or effective permission change. */
export function bindHistorySession(queryClient: QueryClient, store: ReturnType<typeof createStore>) {
    const identity = () => {
        const user = store.get(currentUserAtom);
        return user ? JSON.stringify([user.id, user.role, user.is_system, [...(user.permissions ?? [])].sort()]) : null;
    };
    let previous = identity();
    return store.sub(currentUserAtom, () => {
        const next = identity();
        if (next === previous) return;
        previous = next;
        queryClient.removeQueries({ queryKey: ["forecast.history"] });
    });
}
