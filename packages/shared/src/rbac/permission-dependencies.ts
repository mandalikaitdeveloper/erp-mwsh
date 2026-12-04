// #111 BR3: the keys each registry key needs, as data. A non-read key needs the read key
// of its own scope when that scope has one; each PO write key needs its draft bundle
// (purchase-capabilities.ts). Generated once from the registry; edit by hand.
import type { PermissionKey } from "./permissions.js";
import { parseScopedKey } from "./scoped-keys.js";
import { WAREHOUSE_MASTER_KEYS } from "./warehouse-access.js";

export const PERMISSION_PREREQUISITES = {
  "system:settings:manage": [],
  "system:division:manage": [],
  "system:position:manage": [],
  "system:role:manage": [],
  "system:account:assign": [],
  "system:integration:read": [],
  "system:integration:manage": ["system:integration:read"],
  "master:unit:read": [],
  "master:unit:create": ["master:unit:read"],
  "master:unit:update": ["master:unit:read"],
  "master:unit:delete": ["master:unit:read"],
  "master:charge_category:read": [],
  "master:charge_category:create": ["master:charge_category:read"],
  "master:charge_category:update": ["master:charge_category:read"],
  "master:charge_category:delete": ["master:charge_category:read"],
  "master:exchange_rate:refresh": [],
  "master:user:read": [],
  "activity_log:read": [],
  "activity_log:clean": ["activity_log:read"],
  "supplier:read": [],
  "supplier:create": ["supplier:read"],
  "supplier:update": ["supplier:read"],
  "supplier:delete": ["supplier:read"],
  "supplier:restore": ["supplier:read"],
  "supplier:fragrance:read": [],
  "supplier:fragrance:create": ["supplier:fragrance:read"],
  "supplier:fragrance:update": ["supplier:fragrance:read"],
  "supplier:fragrance:delete": ["supplier:fragrance:read"],
  "supplier:fragrance:restore": ["supplier:fragrance:read"],
  "item:fg:read": [],
  "item:fg:write": ["item:fg:read"],
  "item:fg:delete": ["item:fg:read"],
  "item:rm:read": [],
  "item:rm:write": ["item:rm:read"],
  "item:rm:delete": ["item:rm:read"],
  "item:fg-issuance:read": [],
  "item:fg-issuance:write": ["item:fg-issuance:read"],
  "item:fg-issuance:lock": ["item:fg-issuance:read"],
  "item:fg-issuance:export": ["item:fg-issuance:read"],
  "item:fg-issuance:import": ["item:fg-issuance:read"],
  "item:rm-issuance:read": [],
  "item:rm-issuance:write": ["item:rm-issuance:read"],
  "item:rm-issuance:lock": ["item:rm-issuance:read"],
  "item:rm-issuance:export": ["item:rm-issuance:read"],
  "item:rm-issuance:import": ["item:rm-issuance:read"],
  "inventory:fg:read": [],
  "inventory:fg:write": ["inventory:fg:read"],
  "inventory:fg:delete": ["inventory:fg:read"],
  "inventory:fg-stock:read": [],
  "inventory:fg-stock:write": ["inventory:fg-stock:read"],
  "inventory:fg-stock:reject": ["inventory:fg-stock:read"],
  "inventory:fg-stock:reverse-reject": ["inventory:fg-stock:read"],
  "inventory:stock-condition:read": [],
  "inventory:fg-forecast:read": [],
  "inventory:fg-forecast:write": ["inventory:fg-forecast:read"],
  "inventory:rm:read": [],
  "inventory:rm:write": ["inventory:rm:read"],
  "inventory:rm:delete": ["inventory:rm:read"],
  "inventory:rm-stock:read": [],
  "inventory:rm-stock:write": ["inventory:rm-stock:read"],
  "inventory:rm-forecast:read": [],
  "inventory:rm-forecast:write": ["inventory:rm-forecast:read"],
  "inventory:fg-issuance:read": [],
  "inventory:fg-issuance:write": ["inventory:fg-issuance:read"],
  "inventory:fg-issuance:lock": ["inventory:fg-issuance:read"],
  "inventory:fg-issuance:export": ["inventory:fg-issuance:read"],
  "inventory:issuance-channel:manage": [],
  "inventory:fg-issuance:import": ["inventory:fg-issuance:read"],
  "inventory:rm-issuance:read": [],
  "inventory:rm-issuance:write": ["inventory:rm-issuance:read"],
  "inventory:rm-issuance:lock": ["inventory:rm-issuance:read"],
  "inventory:rm-issuance:export": ["inventory:rm-issuance:read"],
  "inventory:rm-issuance:import": ["inventory:rm-issuance:read"],
  "forecast:read": [],
  "forecast:run": ["forecast:read"],
  "forecast:adjust": ["forecast:read"],
  "forecast:finalize": ["forecast:read"],
  "forecast:unfinalize": ["forecast:read"],
  "forecast:settings": [],
  "forecast:horizon-settings": ["forecast:read"],
  "forecast:acuan-manage": [],
  "forecast:edar-manage": [],
  "forecast:history-clear": [],
  "forecast:rm:read": [],
  "forecast:rm:run": ["forecast:rm:read"],
  "forecast:rm:adjust": ["forecast:rm:read"],
  "forecast:rm:finalize": ["forecast:rm:read"],
  "forecast:rm:unfinalize": ["forecast:rm:read"],
  "forecast:rm:workorder-write": ["forecast:rm:read"],
  "forecast:rm:horizon-settings": ["forecast:rm:read"],
  "forecast:rm:anchor-groups": [],
  "forecast:rm:buffer": [],
  "forecast:recipe:read": [],
  "forecast:recipe:write": ["forecast:recipe:read"],
  "production:recipe:read": [],
  "production:recipe:write": ["production:recipe:read"],
  "prodev:read": [],
  "prodev:manage": ["prodev:read"],
  "prodev:finish": ["prodev:read"],
  "warehouse:read": [],
  "warehouse:create": ["warehouse:read"],
  "warehouse:update": ["warehouse:read"],
  "warehouse:delete": ["warehouse:read"],
  "warehouse:restore": ["warehouse:read"],
  "warehouse:stock:read": ["warehouse:read"],
  "warehouse:opname:read": ["warehouse:read"],
  "warehouse:opname:write": ["warehouse:read", "warehouse:opname:read"],
  "warehouse:opname:approve": ["warehouse:read", "warehouse:opname:read"],
  "warehouse:opname:tolerance": ["warehouse:read", "warehouse:opname:read"],
  "warehouse:transfer:read": ["warehouse:read"],
  "warehouse:transfer:write": ["warehouse:transfer:read", "warehouse:read"],
  "warehouse:transfer:prepare": ["warehouse:transfer:read", "warehouse:read"],
  "warehouse:transfer:approve-send": ["warehouse:transfer:read", "warehouse:read"],
  "warehouse:transfer:send": ["warehouse:transfer:read", "warehouse:read"],
  "warehouse:transfer:receive": ["warehouse:transfer:read", "warehouse:read"],
  "warehouse:transfer:approve-receive": ["warehouse:transfer:read", "warehouse:read"],
  "warehouse:transfer:approve-loss": ["warehouse:transfer:read", "warehouse:read"],
  "warehouse:item-stock:fg:read": [],
  "warehouse:item-stock:fg:write": ["warehouse:item-stock:fg:read"],
  "warehouse:item-stock:fg:reject": ["warehouse:item-stock:fg:read"],
  "warehouse:item-stock:fg:reverse-reject": ["warehouse:item-stock:fg:read"],
  "warehouse:item-stock:rm:read": [],
  "warehouse:item-stock:rm:write": ["warehouse:item-stock:rm:read"],
  "outlet:read": [],
  "outlet:create": ["outlet:read"],
  "outlet:update": ["outlet:read"],
  "outlet:delete": ["outlet:read"],
  "outlet:restore": ["outlet:read"],
  "outlet:sales:read": [],
  "outlet:bardat:read": [],
  "outlet:sales:upload": ["outlet:sales:read"],
  "outlet:bardat:upload": ["outlet:bardat:read"],
  "outlet:stock:read": [],
  "purchase:po:fragrance:read": [],
  "purchase:po:fragrance:write": ["purchase:po:fragrance:read", "supplier:fragrance:read", "inventory:rm:read", "master:charge_category:read"],
  "purchase:po:fragrance:delete": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:order": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:amend": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:publish": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:approve": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:receive": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:reverse": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:pay": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:candidate-approve": ["purchase:po:fragrance:read"],
  "purchase:po:fragrance:candidate-correction": ["purchase:po:fragrance:read"],
  "purchase:po:import:read": [],
  "purchase:po:import:write": ["purchase:po:import:read", "supplier:read", "inventory:rm:read", "master:charge_category:read"],
  "purchase:po:import:delete": ["purchase:po:import:read"],
  "purchase:po:import:order": ["purchase:po:import:read"],
  "purchase:po:import:amend": ["purchase:po:import:read"],
  "purchase:po:import:publish": ["purchase:po:import:read"],
  "purchase:po:import:approve": ["purchase:po:import:read"],
  "purchase:po:import:receive": ["purchase:po:import:read"],
  "purchase:po:import:reverse": ["purchase:po:import:read"],
  "purchase:po:import:pay": ["purchase:po:import:read"],
  "purchase:po:import:candidate-approve": ["purchase:po:import:read"],
  "purchase:po:import:candidate-correction": ["purchase:po:import:read"],
  "purchase:po:local:read": [],
  "purchase:po:local:write": ["purchase:po:local:read", "supplier:read", "inventory:rm:read", "master:charge_category:read"],
  "purchase:po:local:delete": ["purchase:po:local:read"],
  "purchase:po:local:order": ["purchase:po:local:read"],
  "purchase:po:local:amend": ["purchase:po:local:read"],
  "purchase:po:local:publish": ["purchase:po:local:read"],
  "purchase:po:local:approve": ["purchase:po:local:read"],
  "purchase:po:local:receive": ["purchase:po:local:read"],
  "purchase:po:local:reverse": ["purchase:po:local:read"],
  "purchase:po:local:pay": ["purchase:po:local:read"],
  "purchase:po:fragrance:document": ["purchase:po:fragrance:read"],
  "purchase:po:import:document": ["purchase:po:import:read"],
  "purchase:po:local:document": ["purchase:po:local:read"],
  "purchase:po:local:candidate-approve": ["purchase:po:local:read"],
  "purchase:po:local:candidate-correction": ["purchase:po:local:read"],
  "purchase:tracking:read": [],
  "purchase:tracking:write": ["purchase:tracking:read"],
  "qc:incoming:read": [],
  "qc:incoming:create": ["qc:incoming:read"],
  "qc:incoming:receive": ["qc:incoming:read"],
  "qc:incoming:count": ["qc:incoming:read"],
  "qc:incoming:decide": ["qc:incoming:read"],
  "qc:incoming:correct": ["qc:incoming:read"],
  "qc:incoming:cancel": ["qc:incoming:read"],
  "qc:issue:read": [],
  "qc:issue:write": ["qc:issue:read"],
  "qc:issue:return": ["qc:issue:read"],
  "qc:issue:settle": ["qc:issue:read"],
  "qc:issue:reverse": ["qc:issue:read"],
  "qc:handover:read": [],
  "qc:handover:write": ["qc:handover:read"],
  "qc:handover:submit": ["qc:handover:read"],
  "qc:handover:approve-qc": ["qc:handover:read"],
  "qc:handover:approve-rm": ["qc:handover:read"],
  "qc:handover:receive": ["qc:handover:read"],
  "qc:handover:cancel": ["qc:handover:read"],
  "qc:handover:reverse": ["qc:handover:read"],
  "qc:handover:print": ["qc:handover:read"],
  // The scope has no read key: the standard is read with qc:incoming:read (README → Actors and permissions).
  "qc:sampling-standard:manage": ["qc:incoming:read"],
  "user:read": [],
  "user:create": ["user:read"],
  "user:update": ["user:read"],
  "user:delete": ["user:read"],
} as const satisfies Record<PermissionKey, readonly PermissionKey[]>;

const PREREQUISITES: Record<string, readonly string[]> = PERMISSION_PREREQUISITES;

/** Direct prerequisites of a key (empty for an unknown key). */
export function permissionPrerequisites(key: string): readonly string[] {
  return PREREQUISITES[key] ?? [];
}

/**
 * True when `held` meets `prerequisite`: the key itself, or (README BR14) a valid scoped key of
 * that static key, such as `warehouse:read:<slug>` for `warehouse:read`. An invalid scoped key
 * (wildcard, empty slug) meets nothing.
 */
export function isPrerequisiteMet(prerequisite: string, held: Iterable<string>): boolean {
  for (const key of held) {
    if (key === prerequisite) return true;
    const scoped = parseScopedKey(key);
    if (scoped !== null && scoped.base === prerequisite) return true;
  }
  return false;
}

/**
 * Direct prerequisites of `key` that `held` does not meet. README BR14 (revised 2026-11-21): for the
 * four Warehouse master keys only `warehouse:read` itself meets `warehouse:read` (BR17); a scoped
 * Warehouse key still meets it for `warehouse:stock:read` and the keys of other modules.
 * `prerequisitesOf` lets the editor pass the prerequisites of the API list (SSO BR29); the default is the static map.
 */
export function missingPrerequisites(
  key: string,
  held: Iterable<string>,
  prerequisitesOf: (key: string) => readonly string[] = permissionPrerequisites,
): string[] {
  const heldKeys = [...held];
  const exactOnly = WAREHOUSE_MASTER_KEYS.includes(key);
  return prerequisitesOf(key).filter((needed) =>
    exactOnly ? !heldKeys.includes(needed) : !isPrerequisiteMet(needed, heldKeys),
  );
}

/** Keys that list this key as a direct prerequisite. */
export function permissionDependents(key: string): string[] {
  return Object.entries(PREREQUISITES).filter(([, needs]) => needs.includes(key)).map(([dependent]) => dependent);
}
