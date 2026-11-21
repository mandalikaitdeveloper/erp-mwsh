import { permissionLevel, type PermissionLevel } from "@erp/shared/rbac/permission-levels";
import { isPrerequisiteMet, missingPrerequisites, permissionDependents } from "@erp/shared/rbac/permission-dependencies";
import { isValidPermissionKey, type PermissionKey } from "@erp/shared/rbac/permissions";
import { parseScopedKey } from "@erp/shared/rbac/scoped-keys";
import { warehouseAccessChoiceOf, warehouseAccessKeys, type WarehouseAccessChoice } from "@erp/shared/rbac/warehouse-access";

export function togglePermissionScope(selected: ReadonlySet<string>, keys: readonly string[]): Set<string> {
    const next = new Set(selected);
    const all = keys.length > 0 && keys.every((key) => next.has(key));
    keys.forEach((key) => (all ? next.delete(key) : next.add(key)));
    return next;
}

export function permissionDiff(initial: ReadonlySet<string>, selected: ReadonlySet<string>) {
    return {
        added: [...selected].filter((key) => !initial.has(key)).sort(),
        removed: [...initial].filter((key) => !selected.has(key)).sort(),
    };
}

/** "Salin dari Jabatan…": the selection becomes the source Role keys. The diff is against the saved set. */
export function replacePermissionSelection(initial: ReadonlySet<string>, source: readonly string[]) {
    const selected = new Set(source);
    return { selected, diff: permissionDiff(initial, selected) };
}

// ── #111 access levels and automatic prerequisites (docs/modules/rbac/README.md BR1-BR4) ──
// UX only: the backend still validates every key and refuses keys the actor cannot delegate.

export type ScopeLevel = "none" | PermissionLevel;
export type ScopeLevelState = ScopeLevel | "custom";

const LEVEL_ORDER: Record<PermissionLevel, number> = { view: 1, manage: 2, full: 3 };

/** Keys of a scope up to and including `level`. */
const keysUpTo = (keys: readonly string[], level: ScopeLevel): string[] =>
    level === "none" ? [] : keys.filter((key) => LEVEL_ORDER[permissionLevel(key)] <= LEVEL_ORDER[level]);

/** BR2: select every key of `level` and the lower levels in the scope; clear the higher ones. */
export function applyScopeLevel(selected: ReadonlySet<string>, scopeKeys: readonly string[], level: ScopeLevel): Set<string> {
    const next = new Set([...selected].filter((key) => !scopeKeys.includes(key)));
    keysUpTo(scopeKeys, level).forEach((key) => next.add(key));
    return next;
}

/** The level the selection of a scope matches exactly, or "custom". */
export function scopeLevelOf(selected: ReadonlySet<string>, scopeKeys: readonly string[]): ScopeLevelState {
    const held = scopeKeys.filter((key) => selected.has(key)).sort();
    for (const level of ["none", "view", "manage", "full"] as const) {
        const expected = keysUpTo(scopeKeys, level).sort();
        if (expected.length === held.length && expected.every((key, index) => key === held[index])) return level;
    }
    return "custom";
}

/** BR3: select `key` and its prerequisites (transitively); `added` lists the keys that were not selected before. */
export function selectWithPrerequisites(selected: ReadonlySet<string>, key: string): { selected: Set<string>; added: string[] } {
    const next = new Set(selected);
    const added: string[] = [];
    if (next.has(key)) return { selected: next, added };
    next.add(key);
    const stack = [key];
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
        // BR14: a Warehouse key meets `warehouse:read`, so `missingPrerequisites` does not list it.
        for (const needed of missingPrerequisites(current, next)) {
            next.add(needed);
            added.push(needed);
            stack.push(needed);
        }
    }
    return { selected: next, added };
}

/** BR4: clear `key` and every selected key that needs it (transitively); `dependents` is what the confirm lists. */
export function clearWithDependents(selected: ReadonlySet<string>, key: string): { selected: Set<string>; dependents: string[] } {
    const next = new Set(selected);
    next.delete(key);
    const dependents: string[] = [];
    const stack = [key];
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
        // BR14: a Warehouse key stands for `warehouse:read`. Its dependents go only when nothing meets that key any more.
        const needed = parseScopedKey(current)?.base ?? current;
        if (isPrerequisiteMet(needed, next)) continue;
        for (const dependent of permissionDependents(needed)) {
            if (!next.has(dependent)) continue;
            next.delete(dependent);
            dependents.push(dependent);
            stack.push(dependent);
        }
    }
    return { selected: next, dependents };
}

/** BR3 for bulk changes: add the prerequisites of every key that `next` gained over `before`. */
export function withPrerequisites(before: ReadonlySet<string>, next: ReadonlySet<string>): { selected: Set<string>; added: string[] } {
    const selected = new Set(next);
    const added: string[] = [];
    // Walk the missing prerequisites of each newly added key; `next` already holds the key itself.
    const stack = [...next].filter((key) => !before.has(key));
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
        for (const needed of missingPrerequisites(current, selected)) {
            selected.add(needed);
            added.push(needed);
            stack.push(needed);
        }
    }
    return { selected, added };
}

// ── BR16-BR18: the panel "Gudang" builds the `warehouse:*` keys from Cakupan and Level ──
// The rules live in `@erp/shared/rbac/warehouse-access`; these helpers only apply them to a selection.

/**
 * BR16: replace the `warehouse:*` keys of `selected` with the keys of `choice`. "Gudang tertentu" with
 * no Warehouse writes no warehouse key: the panel holds that choice until a Warehouse is picked.
 */
export function applyWarehouseAccess(selected: ReadonlySet<string>, choice: WarehouseAccessChoice): Set<string> {
    const current = warehouseAccessChoiceOf(selected);
    const next = new Set(selected);
    warehouseAccessKeys(current).forEach((key) => next.delete(key));
    current.removed.forEach((key) => next.delete(key));
    if (choice.scope === "specific" && choice.slugs.length === 0) return next;
    warehouseAccessKeys(choice).forEach((key) => next.add(key));
    return next;
}

/**
 * `applyWarehouseAccess` plus BR4: a removed key that another selected key still needs takes its dependents with it.
 * `key` is the first removed key that has dependents; `dependents` is what a confirm lists. A Warehouse key
 * meets `warehouse:read` for the non-master keys (BR14), so a Gudang tertentu choice with a Warehouse clears nothing.
 */
export function applyWarehouseAccessWithDependents(selected: ReadonlySet<string>, choice: WarehouseAccessChoice): { selected: Set<string>; dependents: string[]; key?: string } {
    let next = applyWarehouseAccess(selected, choice);
    const dependents: string[] = [];
    let key: string | undefined;
    for (const removed of [...selected].filter((candidate) => !next.has(candidate))) {
        const result = clearWithDependents(next, removed);
        if (result.dependents.length === 0) continue;
        key ??= removed;
        dependents.push(...result.dependents);
        next = result.selected;
    }
    return { selected: next, dependents, key };
}

/** BR18: drop the `warehouse:*` keys outside the nearest choice; `removed` is what the next save removes. */
export function normalizeWarehouseAccess(selected: ReadonlySet<string>): { selected: Set<string>; removed: string[] } {
    const { removed } = warehouseAccessChoiceOf(selected);
    return { selected: new Set([...selected].filter((key) => !removed.includes(key))), removed };
}

/**
 * BR5, BR15: can the actor give `key` to a Role? UX only; the backend delegation rule decides on save.
 * A Warehouse key needs a system position, the same key, or `warehouse:read`. Unknown and malformed keys never pass.
 */
export function canDelegatePermission(
    key: string,
    actor: { isSuperAdmin: boolean; perms: readonly string[]; has: (key: PermissionKey) => boolean },
): boolean {
    if (isValidPermissionKey(key)) return actor.has(key);
    const scoped = parseScopedKey(key);
    if (!scoped) return false;
    return actor.isSuperAdmin || actor.perms.includes(key) || actor.has(scoped.base);
}
