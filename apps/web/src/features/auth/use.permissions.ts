import { useMemo } from "react";
import { useAtomValue } from "jotai";
import type { PermissionKey } from "@/shared/permissions";
import { parseScopedKey, type ScopedKeyBase } from "@erp/shared/rbac/scoped-keys";
import { isSuperAdminAtom, permissionsAtom } from "./auth.store";

/** True when `perms` holds at least one valid scoped key of `base` (ADR 0008). UX only. */
export function holdsScopedKey(perms: readonly string[], base: ScopedKeyBase): boolean {
    return perms.some((key) => parseScopedKey(key)?.base === base);
}

export interface PermissionChecker {
    /** Raw permission keys held by the current user (empty when unauthenticated). */
    perms: string[];
    /** True when the user bypasses all checks (super-admin role or wildcard perm). */
    isSuperAdmin: boolean;
    /** Holds a single permission. */
    has: (key: PermissionKey) => boolean;
    /** Holds at least one of the given permissions. */
    hasAny: (keys: readonly PermissionKey[]) => boolean;
    /** Holds every one of the given permissions. */
    hasAll: (keys: readonly PermissionKey[]) => boolean;
    /** Holds at least one scoped key of `base`, for example `warehouse:read:<slug>`. */
    hasScoped: (base: ScopedKeyBase) => boolean;
}

/**
 * Read-only view of the current user's permissions, derived from the auth store.
 * Drives `<Can>`, sidebar filtering, and route guards. Memoised on the perm set
 * so consumers don't recompute the lookup Set on every render.
 */
export function usePermissions(): PermissionChecker {
    const perms = useAtomValue(permissionsAtom);
    const isSuperAdmin = useAtomValue(isSuperAdminAtom);

    return useMemo<PermissionChecker>(() => {
        const set = new Set(perms);
        return {
            perms,
            isSuperAdmin,
            has: (key) => isSuperAdmin || set.has(key),
            hasAny: (keys) => isSuperAdmin || keys.some((k) => set.has(k)),
            hasAll: (keys) => isSuperAdmin || keys.every((k) => set.has(k)),
            hasScoped: (base) => isSuperAdmin || holdsScopedKey(perms, base),
        };
    }, [perms, isSuperAdmin]);
}
