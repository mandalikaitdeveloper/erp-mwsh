// Warehouse ux-flow slice 2 (docs/modules/warehouse/ux-flow/README.md BR13, BR14; api.md C9): the Role
// editor offers one "Peran Gudang" per Role. A preset only selects keys: the keys, the server checks,
// and the actor rules do not change. The result reads only the twelve `WAREHOUSE_ACCESS_REQUIRED_KEYS`;
// the Cakupan keys and the Level keys do not change it. Pure: no React, no I/O.
import { PERMISSIONS } from "./permissions.js";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS } from "./warehouse-access.js";

/** "Lihat saja", "Staf Gudang", "Kepala Gudang". */
export const WAREHOUSE_ROLES = ["view", "staff", "head"] as const;
export type WarehouseRole = (typeof WAREHOUSE_ROLES)[number];

/** A saved key set that equals no preset shows "Kustom" (BR14). */
export type WarehouseRoleMatch = WarehouseRole | "custom";

export const WAREHOUSE_ROLE_LABELS: Readonly<Record<WarehouseRoleMatch, string>> = {
  view: "Lihat saja",
  staff: "Staf Gudang",
  head: "Kepala Gudang",
  custom: "Kustom",
};

const WAREHOUSE = PERMISSIONS.warehouse;

const VIEW_KEYS = [WAREHOUSE.transferRead, WAREHOUSE.opnameRead] as const;
const STAFF_KEYS = [
  ...VIEW_KEYS,
  WAREHOUSE.transferWrite,
  WAREHOUSE.transferPrepare,
  WAREHOUSE.transferSend,
  WAREHOUSE.transferReceive,
  WAREHOUSE.opnameWrite,
] as const;
// `warehouse:opname:tolerance` is in no preset (BR13).
const HEAD_KEYS = [
  ...STAFF_KEYS,
  WAREHOUSE.transferApproveSend,
  WAREHOUSE.transferApproveReceive,
  WAREHOUSE.transferApproveLoss,
  WAREHOUSE.opnameApprove,
] as const;

/** BR13: each preset contains the one before it. */
export const WAREHOUSE_ROLE_PRESETS: Readonly<Record<WarehouseRole, readonly string[]>> = {
  view: VIEW_KEYS,
  staff: STAFF_KEYS,
  head: HEAD_KEYS,
};

/** The keys of a preset, in a fixed order. The caller owns the returned array. */
export function warehouseRoleKeys(role: WarehouseRole): string[] {
  return [...WAREHOUSE_ROLE_PRESETS[role]];
}

/**
 * The Peran Gudang of a saved key set (BR14). `null` when the set holds none of the twelve
 * `WAREHOUSE_ACCESS_REQUIRED_KEYS` (no Peran Gudang). The preset whose keys equal the held ones of
 * the twelve, else "custom". Order and duplicates do not matter.
 */
export function warehouseRoleOf(keys: Iterable<string>): WarehouseRoleMatch | null {
  const governed = new Set<string>(WAREHOUSE_ACCESS_REQUIRED_KEYS);
  const held = new Set<string>();
  for (const key of keys) if (governed.has(key)) held.add(key);
  if (held.size === 0) return null;

  const match = WAREHOUSE_ROLES.find((role) => {
    const preset = WAREHOUSE_ROLE_PRESETS[role];
    return preset.length === held.size && preset.every((key) => held.has(key));
  });
  return match ?? "custom";
}
