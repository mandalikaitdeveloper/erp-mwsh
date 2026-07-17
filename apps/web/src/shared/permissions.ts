import {
  PERMISSIONS as SHARED_PERMISSIONS,
  type PermissionKey as SharedPermissionKey,
  getAllPermissionKeys as getAllSharedPermissionKeys,
} from "@erp/shared/rbac/permissions";

const LEGACY_INVENTORY_KEYS = {
  view: "inventory:view",
  create: "inventory:create",
  update: "inventory:update",
  delete: "inventory:delete",
  forceDelete: "inventory:force_delete",
} as const;

export const PERMISSIONS = {
  ...SHARED_PERMISSIONS,
  inventory: { ...SHARED_PERMISSIONS.inventory, ...LEGACY_INVENTORY_KEYS },
} as const;

export type PermissionKey =
  | SharedPermissionKey
  | (typeof LEGACY_INVENTORY_KEYS)[keyof typeof LEGACY_INVENTORY_KEYS];

export function getAllPermissionKeys(): PermissionKey[] {
  return [...getAllSharedPermissionKeys(), ...Object.values(LEGACY_INVENTORY_KEYS)];
}

export const WILDCARD_PERMISSION = "*";

export const SUPER_ADMIN_ROLES: readonly string[] = ["developer"];
