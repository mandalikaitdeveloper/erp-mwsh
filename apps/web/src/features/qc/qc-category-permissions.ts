import type { PermissionKey } from "@/shared/permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { PurchaseOrderCategory } from "@/features/purchase/po/po-permissions";

const QC_CATEGORY_READ: Record<PurchaseOrderCategory, PermissionKey> = {
    FRAGRANCE: PERMISSIONS.qc.categoryFragranceRead,
    IMPORT: PERMISSIONS.qc.categoryImportRead,
    LOCAL: PERMISSIONS.qc.categoryLocalRead,
};

/** The QC key of one PO category. It gates QC data of that category and grants no Purchase access (qc/category-scope BR2, BR7). */
export const qcCategoryRead = (category: PurchaseOrderCategory): PermissionKey => QC_CATEGORY_READ[category];
