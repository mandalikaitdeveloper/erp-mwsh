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
