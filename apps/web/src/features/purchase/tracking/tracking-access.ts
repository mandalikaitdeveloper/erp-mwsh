import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { ApiClientError } from "@/lib/api";
import type { jotaiStore } from "@/lib/store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

/**
 * Pelacakan PO access rule (UX only; the API `requirePerm` is the authority). Opening the tracker needs the tracking
 * read key and at least one PO category read key. Writing also needs the tracking write key.
 */
const TRACKING_READ: PermissionKey = PERMISSIONS.purchase.trackingRead;
const TRACKING_WRITE: PermissionKey = PERMISSIONS.purchase.trackingWrite;

export const TRACKING_REQUIRED_ALL: readonly PermissionKey[] = [TRACKING_READ];
export const TRACKING_REQUIRED_ANY: readonly PermissionKey[] = PURCHASE_ORDER_READ_PERMISSIONS;

export function canReadTracking(permissions: readonly string[], isSuperAdmin: boolean): boolean {
    if (isSuperAdmin) return true;
    return permissions.includes(TRACKING_READ) && TRACKING_REQUIRED_ANY.some((key) => permissions.includes(key));
}

export function canWriteTracking(permissions: readonly string[], isSuperAdmin: boolean): boolean {
    if (isSuperAdmin) return true;
    return canReadTracking(permissions, false) && permissions.includes(TRACKING_WRITE);
}

/** Route guard. Returns false while the session is not loaded, and throws a 403 when a required grant is missing. */
export function requireTrackingAccess(store: typeof jotaiStore): boolean {
    const user = store.get(currentUserAtom);
    if (!user) return false;
    const permissions = user.permissions ?? [];
    if (canReadTracking(permissions, store.get(isSuperAdminAtom))) return true;
    const missing = permissions.includes(TRACKING_READ) ? TRACKING_REQUIRED_ANY : [TRACKING_READ];
    throw new ApiClientError(403, `Permission required: ${missing.join(", ")}`);
}
