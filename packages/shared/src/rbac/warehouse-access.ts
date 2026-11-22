// README BR16–BR18 (access-scope, revision 2026-11-21): a Role sets its Warehouse access with two
// choices, the Cakupan (scope) and the Level. The Role editor builds the `warehouse:*` keys from
// them, and reads them back from a saved key set. The Role save uses the BR17 check. Pure: no
// React, no I/O. `drp:warehouse:read` is a DRP key, not a Warehouse key.
import { PERMISSIONS } from "./permissions.js";
import { buildWarehouseReadKey, parseWarehouseReadKey } from "./scoped-keys.js";

/** "Tidak ada akses", "Semua gudang" (`warehouse:read`), "Gudang tertentu" (`warehouse:read:<slug>`). */
export type WarehouseScope = "none" | "all" | "specific";

/** Cumulative: "Lihat data", "Lihat data + stok", "Kelola master". */
export type WarehouseLevel = "view" | "stock" | "master";

export type WarehouseAccessChoice = {
  scope: WarehouseScope;
  level: WarehouseLevel;
  /** The named Warehouses of the scope "specific". Empty for the other scopes. */
  slugs: readonly string[];
};

export type WarehouseAccessMatch = {
  scope: WarehouseScope;
  level: WarehouseLevel;
  slugs: string[];
  /** True when the held `warehouse:*` keys differ from the keys of this choice (BR18). */
  adjusted: boolean;
  /** Held `warehouse:*` keys outside this choice: the keys the next save removes. */
  removed: string[];
};

const WAREHOUSE = PERMISSIONS.warehouse;

/** The four master keys: they need the scope "Semua gudang" (BR17). */
export const WAREHOUSE_MASTER_KEYS: readonly string[] = [
  WAREHOUSE.create,
  WAREHOUSE.update,
  WAREHOUSE.delete,
  WAREHOUSE.restore,
];

const STATIC_WAREHOUSE_KEYS: ReadonlySet<string> = new Set([
  WAREHOUSE.read,
  WAREHOUSE.stockRead,
  ...WAREHOUSE_MASTER_KEYS,
]);

/** True for a static `warehouse:*` key of the registry or a valid `warehouse:read:<slug>` key. */
function isWarehouseKey(key: string): boolean {
  return STATIC_WAREHOUSE_KEYS.has(key) || parseWarehouseReadKey(key) !== null;
}

/** The keys of a choice, in a fixed order (BR16). Throws for "specific" with "master" or a malformed slug. */
export function warehouseAccessKeys(choice: WarehouseAccessChoice): string[] {
  if (choice.scope === "none") return [];
  if (choice.scope === "specific" && choice.level === "master") {
    throw new Error("Level master needs the scope all");
  }

  const keys: string[] =
    choice.scope === "all"
      ? [WAREHOUSE.read]
      : [...new Set(choice.slugs)].map((slug) => buildWarehouseReadKey(slug));
  if (choice.level !== "view") keys.push(WAREHOUSE.stockRead);
  if (choice.level === "master") keys.push(...WAREHOUSE_MASTER_KEYS);
  return keys;
}

/**
 * The nearest choice of a saved key set (BR18). Scope: "all" when `warehouse:read` is held,
 * "specific" when only scoped keys are held, "none" otherwise. Level: the highest one whose keys
 * are all held for that scope ("master" only for "all").
 */
export function warehouseAccessChoiceOf(held: Iterable<string>): WarehouseAccessMatch {
  const heldKeys = new Set(held);
  const heldWarehouse = [...heldKeys].filter(isWarehouseKey);
  const slugs = heldWarehouse.flatMap((key) => parseWarehouseReadKey(key) ?? []);

  const scope: WarehouseScope = heldKeys.has(WAREHOUSE.read) ? "all" : slugs.length > 0 ? "specific" : "none";
  const hasStock = heldKeys.has(WAREHOUSE.stockRead);
  const level: WarehouseLevel =
    scope === "none" || !hasStock
      ? "view"
      : scope === "all" && WAREHOUSE_MASTER_KEYS.every((key) => heldKeys.has(key))
        ? "master"
        : "stock";

  const choiceSlugs = scope === "specific" ? slugs : [];
  const choiceKeys = new Set(warehouseAccessKeys({ scope, level, slugs: choiceSlugs }));
  const removed = heldWarehouse.filter((key) => !choiceKeys.has(key));
  return { scope, level, slugs: choiceSlugs, adjusted: removed.length > 0, removed };
}

/** BR17: true when `held` has a master key and no `warehouse:read`. A Warehouse key does not help. */
export function holdsMasterKeyWithoutWarehouseRead(held: Iterable<string>): boolean {
  const heldKeys = new Set(held);
  return !heldKeys.has(WAREHOUSE.read) && WAREHOUSE_MASTER_KEYS.some((key) => heldKeys.has(key));
}
