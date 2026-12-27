import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { ApiClientError } from "@/lib/api";
import type { jotaiStore } from "@/lib/store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

/**
 * Purchase Payment access rule (BR17; UX only, the API `requirePerm` is the authority). Opening the page needs the
 * payment read key and at least one PO category read key. The page shows only the categories the token reads.
 */
export const PAYMENT_READ: PermissionKey = PERMISSIONS.purchase.paymentRead;

export const PAYMENT_REQUIRED_ALL: readonly PermissionKey[] = [PAYMENT_READ];
export const PAYMENT_REQUIRED_ANY: readonly PermissionKey[] = PURCHASE_ORDER_READ_PERMISSIONS;

export function canReadPayment(permissions: readonly string[], isSuperAdmin: boolean): boolean {
    if (isSuperAdmin) return true;
    return permissions.includes(PAYMENT_READ) && PAYMENT_REQUIRED_ANY.some((key) => permissions.includes(key));
}

/** Route guard. Returns false while the session is not loaded, and throws a 403 when a required grant is missing (AC24). */
export function requirePaymentAccess(store: typeof jotaiStore): boolean {
    const user = store.get(currentUserAtom);
    if (!user) return false;
    const permissions = user.permissions ?? [];
    if (canReadPayment(permissions, store.get(isSuperAdminAtom))) return true;
    const missing = permissions.includes(PAYMENT_READ) ? PAYMENT_REQUIRED_ANY : [PAYMENT_READ];
    throw new ApiClientError(403, `Permission required: ${missing.join(", ")}`);
}
