import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

/** The read key of a PO category: a PO link of the unit panel shows only for its holder (PK5, ui.md:126, :220). UX only. */
export const PO_READ_KEY: Record<PurchaseOrderCategoryDTO, PermissionKey> = {
    FRAGRANCE: PERMISSIONS.purchase.fragranceRead,
    LOCAL: PERMISSIONS.purchase.localRead,
    IMPORT: PERMISSIONS.purchase.importRead,
};
