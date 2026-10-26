import { permissionLevel, type PermissionLevel } from "@erp/shared/rbac/permission-levels";
import { permissionDependents, permissionPrerequisites } from "@erp/shared/rbac/permission-dependencies";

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
    const stack = [key];
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
        if (next.has(current)) continue;
        next.add(current);
        if (current !== key) added.push(current);
        stack.push(...permissionPrerequisites(current));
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
        for (const dependent of permissionDependents(current)) {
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
    // Walk the prerequisites of each newly added key; `next` already holds the key itself.
    const stack = [...next].filter((key) => !before.has(key)).flatMap((key) => [...permissionPrerequisites(key)]);
    for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
        if (selected.has(current)) continue;
        selected.add(current);
        added.push(current);
        stack.push(...permissionPrerequisites(current));
    }
    return { selected, added };
}
