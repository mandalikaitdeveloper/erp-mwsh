import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PurchaseOrderCategory } from "@erp/shared/enums";
import { PURCHASE_ORDER_READ_PERMISSIONS, poPermission, qcIncomingCreatePermissions } from "@/features/purchase/po/po-permissions";
import { ApiClientError } from "@/lib/api";
import type { jotaiStore } from "@/lib/store";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ResponsePurchaseTrackingDetailDTO } from "@erp/shared/purchase/tracking/tracking.schema";

/**
 * PO Tracking access rule (UX only; the API `requirePerm` is the authority). Opening the tracker needs the tracking
 * read key and at least one PO category read key. Writing also needs the tracking write key, and the API must report
 * a writable PO (`capabilities`).
 */
export const TRACKING_READ: PermissionKey = PERMISSIONS.purchase.trackingRead;
export const TRACKING_WRITE: PermissionKey = PERMISSIONS.purchase.trackingWrite;

export const TRACKING_REQUIRED_ALL: readonly PermissionKey[] = [TRACKING_READ];
export const TRACKING_REQUIRED_ANY: readonly PermissionKey[] = PURCHASE_ORDER_READ_PERMISSIONS;

export function canReadTracking(permissions: readonly string[], isSuperAdmin: boolean): boolean {
    if (isSuperAdmin) return true;
    return permissions.includes(TRACKING_READ) && TRACKING_REQUIRED_ANY.some((key) => permissions.includes(key));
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

/**
 * The category that a list URL must carry (UX only; like the PO list, one category at a time): the first category the
 * user may read when the URL has none or one the user may not read, otherwise null (no redirect). A list route redirects
 * to it before its loader runs, so the loader and the component read the same feed key. Null as well while the session
 * is not loaded or when the user reads no category; `useTrackingCategories` then decides in the component.
 */
export function trackingCategoryRedirect(store: typeof jotaiStore, selected: PurchaseOrderCategoryDTO | undefined): PurchaseOrderCategoryDTO | null {
    const user = store.get(currentUserAtom);
    if (!user) return null;
    const permissions = user.permissions ?? [];
    const isSuperAdmin = store.get(isSuperAdminAtom);
    const readable = (category: PurchaseOrderCategoryDTO): boolean => isSuperAdmin || permissions.includes(poPermission(category, "read"));
    if (selected !== undefined && readable(selected)) return null;
    return PurchaseOrderCategory.find(readable) ?? null;
}

/**
 * Whether the current identity may change tracking data on this PO right now: the tracking write grant and a writable
 * PO state from the API. Controls and save handlers read it from the live detail, so a form that stays open turns
 * read-only when the PO becomes cancelled or the grant disappears.
 */
export function useTrackingWriteAccess(capabilities: ResponsePurchaseTrackingDetailDTO["capabilities"]): boolean {
    const { has } = usePermissions();
    return has(TRACKING_WRITE) && capabilities.can_write && capabilities.mode !== "READ_ONLY";
}

/**
 * Whether the current identity may send documents to QC from a shipment save (UX only; the API is the authority): the
 * QC create key and the receive key of the PO category (shipment-arrival BR4). Opening the linked incoming needs the
 * QC read key. Deleting a stored document needs the QC create key and the category read key, not the receive key
 * (the attachment route checks the owner write key and the Purchase category read key).
 */
export function useTrackingDocumentAccess(category: PurchaseOrderCategoryDTO): { canSend: boolean; canDelete: boolean; canOpenIncoming: boolean } {
    const { has, hasAll } = usePermissions();
    return {
        canSend: hasAll(qcIncomingCreatePermissions(category)),
        canDelete: has(PERMISSIONS.qc.incomingCreate) && has(poPermission(category, "read")),
        canOpenIncoming: has(PERMISSIONS.qc.incomingRead),
    };
}
