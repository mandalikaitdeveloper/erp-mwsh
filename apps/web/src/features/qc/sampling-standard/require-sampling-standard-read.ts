import { useAtomValue } from "jotai";
import type { AuthUser } from "@/features/auth/auth.schema";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { isServer } from "@/lib/ssr";
import type { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

/** A signed-in user without the Incoming read grant may not read a sampling standard (BR14). */
const lacksRead = (user: AuthUser | null, isSuperAdmin: boolean): boolean =>
    user !== null && !isSuperAdmin && !user.permissions?.includes(PERMISSIONS.qc.incomingRead);

const accessDenied = () => new ApiClientError(403, "Akses Ditolak");

export function requireSamplingStandardRead({ context }: { context: { store: typeof jotaiStore } }) {
    if (isServer) return;
    if (lacksRead(context.store.get(currentUserAtom), context.store.get(isSuperAdminAtom))) throw accessDenied();
}

/**
 * The guard of a mounted screen (FS01): when the read grant goes while the page stays open, the page throws the
 * route denial at once, so no cached note or actor email stays visible. `watchSamplingStandardScope` drops the cache.
 */
export function useRequireSamplingStandardRead(): void {
    const user = useAtomValue(currentUserAtom);
    const isSuperAdmin = useAtomValue(isSuperAdminAtom);
    if (lacksRead(user, isSuperAdmin)) throw accessDenied();
}
