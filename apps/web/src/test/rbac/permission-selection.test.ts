import { describe, expect, test } from "vitest";
import { permissionDiff, togglePermissionScope } from "@/features/rbac/position/permission-selection";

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
