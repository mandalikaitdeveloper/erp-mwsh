import type { PurchaseOrderCategoryDTO } from "../enums.js";
import { PERMISSIONS, type PermissionKey } from "./permissions.js";

export type PurchaseCapability = "read" | "draft";

const purchaseReadPermissions = {
  FRAGRANCE: PERMISSIONS.purchase.fragranceRead,
  IMPORT: PERMISSIONS.purchase.importRead,
  LOCAL: PERMISSIONS.purchase.localRead,
} satisfies Record<PurchaseOrderCategoryDTO, PermissionKey>;

const purchaseWritePermissions = {
  FRAGRANCE: PERMISSIONS.purchase.fragranceWrite,
  IMPORT: PERMISSIONS.purchase.importWrite,
  LOCAL: PERMISSIONS.purchase.localWrite,
} satisfies Record<PurchaseOrderCategoryDTO, PermissionKey>;

/** Supplier master key a PO category's lookups need (Fragrance has its own master). */
export function purchaseSupplierReadPermission(category: PurchaseOrderCategoryDTO): PermissionKey {
  return category === "FRAGRANCE"
    ? PERMISSIONS.supplier.fragranceRead
    : PERMISSIONS.supplier.read;
}

/**
 * `read` mirrors the backend page boundary: only the PO category key. Supplier
 * lookups inside those pages gate themselves on `purchaseSupplierReadPermission`.
 * `draft` is the full bundle the draft editor needs (supplier, warehouse, RM, charge category).
 */
export function purchaseCapabilityPermissions(
  category: PurchaseOrderCategoryDTO,
  capability: PurchaseCapability,
): readonly PermissionKey[] {
  if (capability === "read") {
    return [purchaseReadPermissions[category]];
  }

  return [
    purchaseReadPermissions[category],
    purchaseWritePermissions[category],
    purchaseSupplierReadPermission(category),
    PERMISSIONS.warehouse.read,
    PERMISSIONS.inventory.rmRead,
    // Charge category picker (draft editor + amend drawer).
    PERMISSIONS.master.chargeCategoryRead,
  ];
}

export function missingPurchaseCapabilityPermissions(
  category: PurchaseOrderCategoryDTO,
  capability: PurchaseCapability,
  held: readonly string[],
  bypass = false,
): PermissionKey[] {
  if (bypass) return [];
  return purchaseCapabilityPermissions(category, capability)
    .filter((permission) => !held.includes(permission));
}
