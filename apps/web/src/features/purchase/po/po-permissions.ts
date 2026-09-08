import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";

export type PurchaseOrderPermissionAction = "read" | "write" | "delete" | "order" | "receive" | "reverse" | "pay";
export type PurchaseOrderCategory = ResponsePurchaseOrderDTO["category"];

const permissions: Record<PurchaseOrderCategory, Record<PurchaseOrderPermissionAction, PermissionKey>> = {
    FRAGRANCE: {
        read: PERMISSIONS.purchase.fragranceRead,
        write: PERMISSIONS.purchase.fragranceWrite,
        delete: PERMISSIONS.purchase.fragranceDelete,
        order: PERMISSIONS.purchase.fragranceOrder,
        receive: PERMISSIONS.purchase.fragranceReceive,
        reverse: PERMISSIONS.purchase.fragranceReverse,
        pay: PERMISSIONS.purchase.fragrancePay,
    },
    IMPORT: {
        read: PERMISSIONS.purchase.importRead,
        write: PERMISSIONS.purchase.importWrite,
        delete: PERMISSIONS.purchase.importDelete,
        order: PERMISSIONS.purchase.importOrder,
        receive: PERMISSIONS.purchase.importReceive,
        reverse: PERMISSIONS.purchase.importReverse,
        pay: PERMISSIONS.purchase.importPay,
    },
    LOCAL: {
        read: PERMISSIONS.purchase.localRead,
        write: PERMISSIONS.purchase.localWrite,
        delete: PERMISSIONS.purchase.localDelete,
        order: PERMISSIONS.purchase.localOrder,
        receive: PERMISSIONS.purchase.localReceive,
        reverse: PERMISSIONS.purchase.localReverse,
        pay: PERMISSIONS.purchase.localPay,
    },
};

export const PURCHASE_ORDER_READ_PERMISSIONS: PermissionKey[] = [
    permissions.FRAGRANCE.read,
    permissions.IMPORT.read,
    permissions.LOCAL.read,
];

export const PURCHASE_ORDER_WRITE_PERMISSIONS: PermissionKey[] = [
    permissions.FRAGRANCE.write,
    permissions.IMPORT.write,
    permissions.LOCAL.write,
];

export const poPermission = (
    category: PurchaseOrderCategory,
    action: PurchaseOrderPermissionAction,
): PermissionKey => permissions[category][action];

export const purchaseOrderDraftRoute: Record<PurchaseOrderCategory, string> = {
    FRAGRANCE: "/purchase/draft/fragrance",
    IMPORT: "/purchase/draft/import",
    LOCAL: "/purchase/draft/local",
};

export const purchaseOrderLifecycleRoute: Record<PurchaseOrderCategory, string> = {
    FRAGRANCE: "/purchase/po/fragrance",
    IMPORT: "/purchase/po/import",
    LOCAL: "/purchase/po/local",
};

/** Temporary compatibility alias for Open consumers until the Open track is removed. */
export const purchaseOrderOpenRoute = purchaseOrderLifecycleRoute;

const CATEGORY_PRIORITY = ["FRAGRANCE", "IMPORT", "LOCAL"] as const satisfies PurchaseOrderCategory[];

export type PurchaseOrderAuthSnapshot = {
    permissions: readonly string[];
    isSuperAdmin: boolean;
};

/** First PO category the current user can read, in sidebar priority order. */
export function firstReadablePurchaseOrderCategory(auth: PurchaseOrderAuthSnapshot): PurchaseOrderCategoryDTO | null {
    if (auth.isSuperAdmin) return CATEGORY_PRIORITY[0];
    return CATEGORY_PRIORITY.find((category) => auth.permissions.includes(poPermission(category, "read"))) ?? null;
}

export const supplierMatchesPurchaseOrderCategory = (
    supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" },
    category: PurchaseOrderCategory,
): boolean => category === "FRAGRANCE"
    ? supplier.is_fragrance
    : !supplier.is_fragrance && supplier.source === category;
