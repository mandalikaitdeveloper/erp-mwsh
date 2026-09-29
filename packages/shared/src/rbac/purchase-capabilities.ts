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

export function purchaseCapabilityPermissions(
  category: PurchaseOrderCategoryDTO,
  capability: PurchaseCapability,
): readonly PermissionKey[] {
  const supplierPermission = category === "FRAGRANCE"
    ? PERMISSIONS.supplier.fragranceRead
    : PERMISSIONS.supplier.read;

  if (capability === "read") {
    return [purchaseReadPermissions[category], supplierPermission];
  }

  return [
    purchaseReadPermissions[category],
    purchaseWritePermissions[category],
    supplierPermission,
    PERMISSIONS.warehouse.read,
    PERMISSIONS.inventory.rmRead,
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
