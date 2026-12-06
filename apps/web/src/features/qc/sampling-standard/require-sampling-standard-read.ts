import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { isServer } from "@/lib/ssr";
import type { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export function requireSamplingStandardRead({ context }: { context: { store: typeof jotaiStore } }) {
    if (isServer) return;
    const user = context.store.get(currentUserAtom);
    if (user && !context.store.get(isSuperAdminAtom) && !user.permissions?.includes(PERMISSIONS.qc.incomingRead)) {
        throw new ApiClientError(403, "Akses Ditolak");
    }
}
