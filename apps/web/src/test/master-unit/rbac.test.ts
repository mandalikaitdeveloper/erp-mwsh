/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { filterSidebarGroups, SIDEBAR_GROUPS } from "@/components/layout/sidebar.config";
import { createStore } from "jotai/vanilla";
import { currentUserAtom } from "@/features/auth/auth.store";
import { requirePermission } from "@/features/auth/require-permission";

describe("Master Unit RBAC", () => {
    it("sidebar hides Unit without master.unitRead", () => {
        const can = (perm: PermissionKey | PermissionKey[]) => {
            if (Array.isArray(perm)) return perm.some(p => p !== PERMISSIONS.master.unitRead);
            return perm !== PERMISSIONS.master.unitRead;
        };
        const filtered = filterSidebarGroups(SIDEBAR_GROUPS, can);
        const hasUnit = filtered.some(g =>
            g.items.some(i => i.url === "/master/unit" || (i.items && i.items.some(sub => sub.url === "/master/unit")))
        );
        expect(hasUnit).toBe(false);
    });

    it("route beforeLoad requires master.unitRead", () => {
        const store = createStore();
        store.set(currentUserAtom, {
            id: "unit-rbac-user",
            email: "unit-rbac@test.local",
            status: "ACTIVE",
            role: "staff",
            permissions: [],
            profile: { first_name: "Unit", last_name: null, photo: null },
        });

        expect(() => requirePermission(store, PERMISSIONS.master.unitRead)).toThrow();
    });
});
