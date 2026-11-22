import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
export { firstReadablePurchaseOrderCategory } from "./po-capability-guard";

export type PurchaseOrderPermissionAction = "read" | "write" | "delete" | "order" | "amend" | "publish" | "approve" | "receive" | "reverse" | "pay" | "document" | "candidate-approve" | "candidate-correction";
export type PurchaseOrderCategory = PurchaseOrderCategoryDTO;

const permissions: Record<PurchaseOrderCategory, Record<PurchaseOrderPermissionAction, PermissionKey>> = {
    FRAGRANCE: {
        read: PERMISSIONS.purchase.fragranceRead,
        write: PERMISSIONS.purchase.fragranceWrite,
        delete: PERMISSIONS.purchase.fragranceDelete,
        order: PERMISSIONS.purchase.fragranceOrder,
        amend: PERMISSIONS.purchase.fragranceAmend,
        publish: PERMISSIONS.purchase.fragrancePublish,
        approve: PERMISSIONS.purchase.fragranceApprove,
        receive: PERMISSIONS.purchase.fragranceReceive,
        reverse: PERMISSIONS.purchase.fragranceReverse,
        pay: PERMISSIONS.purchase.fragrancePay,
        document: PERMISSIONS.purchase.fragranceDocument,
        "candidate-approve": PERMISSIONS.purchase.fragranceCandidateApprove,
        "candidate-correction": PERMISSIONS.purchase.fragranceCandidateCorrection,
    },
    IMPORT: {
        read: PERMISSIONS.purchase.importRead,
        write: PERMISSIONS.purchase.importWrite,
        delete: PERMISSIONS.purchase.importDelete,
        order: PERMISSIONS.purchase.importOrder,
        amend: PERMISSIONS.purchase.importAmend,
        publish: PERMISSIONS.purchase.importPublish,
        approve: PERMISSIONS.purchase.importApprove,
        receive: PERMISSIONS.purchase.importReceive,
        reverse: PERMISSIONS.purchase.importReverse,
        pay: PERMISSIONS.purchase.importPay,
        document: PERMISSIONS.purchase.importDocument,
        "candidate-approve": PERMISSIONS.purchase.importCandidateApprove,
        "candidate-correction": PERMISSIONS.purchase.importCandidateCorrection,
    },
    LOCAL: {
        read: PERMISSIONS.purchase.localRead,
        write: PERMISSIONS.purchase.localWrite,
        delete: PERMISSIONS.purchase.localDelete,
        order: PERMISSIONS.purchase.localOrder,
        amend: PERMISSIONS.purchase.localAmend,
        publish: PERMISSIONS.purchase.localPublish,
        approve: PERMISSIONS.purchase.localApprove,
        receive: PERMISSIONS.purchase.localReceive,
        reverse: PERMISSIONS.purchase.localReverse,
        pay: PERMISSIONS.purchase.localPay,
        document: PERMISSIONS.purchase.localDocument,
        "candidate-approve": PERMISSIONS.purchase.localCandidateApprove,
        "candidate-correction": PERMISSIONS.purchase.localCandidateCorrection,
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

export const PURCHASE_ORDER_APPROVE_PERMISSIONS: PermissionKey[] = [
    permissions.FRAGRANCE.approve,
    permissions.IMPORT.approve,
    permissions.LOCAL.approve,
];

export const anyPurchaseApprovePermission = (): PermissionKey[] => PURCHASE_ORDER_APPROVE_PERMISSIONS;

// Tandai Tiba on a Tracking shipment creates the QC incoming: it needs the QC create key and the category receive key.
// A QC key never grants Purchase category access (QC contract §5).
export const qcIncomingCreatePermissions = (category: PurchaseOrderCategory): PermissionKey[] => [
    PERMISSIONS.qc.incomingCreate,
    permissions[category].receive,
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

export type PurchaseOrderAuthSnapshot = {
    permissions: readonly string[];
    isSuperAdmin: boolean;
};

export const supplierMatchesPurchaseOrderCategory = (
    supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" },
    category: PurchaseOrderCategory,
): boolean => category === "FRAGRANCE"
    ? supplier.is_fragrance
    : !supplier.is_fragrance && supplier.source === category;
