import { describe, expect, test } from "vitest";
import { permissionDiff, replacePermissionSelection, togglePermissionScope } from "@/features/rbac/role/permission-selection";

describe("permission selection", () => {
    test("toggles an all-selected scope off and an incomplete scope on", () => {
        expect([...togglePermissionScope(new Set(["a", "b"]), ["a", "b"])].sort()).toEqual([]);
        expect([...togglePermissionScope(new Set(["a"]), ["a", "b"])].sort()).toEqual(["a", "b"]);
    });

    test("computes sorted added and removed keys without touching unrelated scopes", () => {
        const diff = permissionDiff(new Set(["a", "outside"]), new Set(["b", "outside"]));
        expect(diff).toEqual({ added: ["b"], removed: ["a"] });
    });
});

describe("copy from another Role", () => {
    test("replaces the selection with the source keys and reports the diff against the saved set", () => {
        const initial = new Set(["a", "b"]);
        const result = replacePermissionSelection(initial, ["b", "c", "c"]);
        expect([...result.selected].sort()).toEqual(["b", "c"]);
        expect(result.diff).toEqual({ added: ["c"], removed: ["a"] });
        expect([...initial].sort()).toEqual(["a", "b"]);
    });

    test("an empty source clears the selection", () => {
        const result = replacePermissionSelection(new Set(["a"]), []);
        expect(result.selected.size).toBe(0);
        expect(result.diff).toEqual({ added: [], removed: ["a"] });
    });
});

// #111: access levels per scope and automatic prerequisites (docs/modules/rbac/README.md BR1-BR4).
import { applyScopeLevel, clearWithDependents, scopeLevelOf, selectWithPrerequisites, withPrerequisites } from "@/features/rbac/role/permission-selection";

describe("access level per scope", () => {
    const warehouse = ["warehouse:read", "warehouse:create", "warehouse:update", "warehouse:delete"];

    test("Kelola selects view and manage keys and clears full keys (AC1)", () => {
        const next = applyScopeLevel(new Set(["warehouse:delete", "outside"]), warehouse, "manage");
        expect([...next].sort()).toEqual(["outside", "warehouse:create", "warehouse:read", "warehouse:update"]);
    });

    test("Penuh selects every key; Tidak ada clears the scope only (AC2)", () => {
        expect([...applyScopeLevel(new Set(), warehouse, "full")].sort()).toEqual([...warehouse].sort());
        expect([...applyScopeLevel(new Set([...warehouse, "outside"]), warehouse, "none")]).toEqual(["outside"]);
    });

    test("scopeLevelOf names the level, or custom when the selection matches none (AC3)", () => {
        expect(scopeLevelOf(new Set(), warehouse)).toBe("none");
        expect(scopeLevelOf(new Set(["warehouse:read"]), warehouse)).toBe("view");
        expect(scopeLevelOf(new Set(["warehouse:read", "warehouse:create", "warehouse:update"]), warehouse)).toBe("manage");
        expect(scopeLevelOf(new Set(warehouse), warehouse)).toBe("full");
        expect(scopeLevelOf(new Set(["warehouse:read", "warehouse:delete"]), warehouse)).toBe("custom");
    });
});

describe("automatic prerequisites", () => {
    test("selecting a PO write key adds its read key and the draft bundle and reports them (AC4)", () => {
        const result = selectWithPrerequisites(new Set(), "purchase:po:local:write");
        expect(result.selected.has("purchase:po:local:write")).toBe(true);
        expect(result.added.sort()).toEqual(["inventory:rm:read", "master:charge_category:read", "purchase:po:local:read", "supplier:read", "warehouse:read"]);
    });

    test("already selected prerequisites are not reported again", () => {
        const result = selectWithPrerequisites(new Set(["warehouse:read", "supplier:read"]), "purchase:po:local:write");
        expect(result.added).not.toContain("warehouse:read");
        expect(result.added).not.toContain("supplier:read");
    });

    test("clearing a needed key lists and clears its selected dependents, transitively (AC5)", () => {
        const selected = new Set(["warehouse:read", "warehouse:delete", "purchase:po:local:read", "purchase:po:local:write", "outside"]);
        const result = clearWithDependents(selected, "warehouse:read");
        expect(result.dependents.sort()).toEqual(["purchase:po:local:write", "warehouse:delete"]);
        expect([...result.selected].sort()).toEqual(["outside", "purchase:po:local:read"]);
    });

    test("clearing a key nobody needs reports no dependents", () => {
        const result = clearWithDependents(new Set(["warehouse:delete", "warehouse:read"]), "warehouse:delete");
        expect(result.dependents).toEqual([]);
        expect([...result.selected]).toEqual(["warehouse:read"]);
    });
});

describe("bulk prerequisites (code review §B r1 F1)", () => {
    test("adds the prerequisites of every key a bulk change added, once each", () => {
        const before = new Set(["warehouse:read"]);
        const next = new Set(["warehouse:read", "purchase:po:local:read", "purchase:po:local:write"]);
        const result = withPrerequisites(before, next);
        expect(result.added.sort()).toEqual(["inventory:rm:read", "master:charge_category:read", "supplier:read"]);
        expect(result.selected.has("supplier:read")).toBe(true);
    });

    test("a bulk change that removes keys adds nothing", () => {
        const result = withPrerequisites(new Set(["warehouse:read", "warehouse:delete"]), new Set(["warehouse:read"]));
        expect(result.added).toEqual([]);
        expect([...result.selected]).toEqual(["warehouse:read"]);
    });
});
