/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { createStore } from "jotai";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { filterSidebarGroups, isPathActive, SIDEBAR_GROUPS } from "@/components/layout/sidebar.config";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";

function makeUser(permissions: string[]): AuthUser {
    return {
        id: "acc-1",
        email: "staff@erp.local",
        status: "ACTIVE",
        role: "STAFF",
        is_system: false,
        permissions,
        profile: { first_name: "Staff", last_name: null, photo: null },
    };
}

describe("stock opname RBAC gating (FQ04)", () => {
    it("skips before user loads (bootstrap race), passes with opname:read, and redirects without it", () => {
        expect(() => requirePermission(createStore(), PERMISSIONS.warehouse.opnameRead)).not.toThrow();

        const deniedStore = createStore();
        deniedStore.set(currentUserAtom, makeUser([PERMISSIONS.warehouse.read]));
        expect(() => requirePermission(deniedStore, PERMISSIONS.warehouse.opnameRead)).toThrow();

        const allowedStore = createStore();
        allowedStore.set(currentUserAtom, makeUser([PERMISSIONS.warehouse.opnameRead]));
        expect(() => requirePermission(allowedStore, PERMISSIONS.warehouse.opnameRead)).not.toThrow();
    });

    it("shows Stock Opname sidebar item only with warehouse:opname:read and keeps Gudang inactive on its URL", () => {
        const can = (perms: string[]) => (perm: PermissionKey | PermissionKey[]) => {
            const set = new Set(perms);
            const keys = Array.isArray(perm) ? perm : [perm];
            return keys.some((k) => set.has(k));
        };

        const deniedUrls = filterSidebarGroups(SIDEBAR_GROUPS, can([PERMISSIONS.warehouse.read])).flatMap((g) =>
            g.items.flatMap((i) => [i.url, ...(i.items ?? []).map((s) => s.url)]),
        );
        expect(deniedUrls).not.toContain("/warehouse/stock-opname");

        const allowedUrls = filterSidebarGroups(SIDEBAR_GROUPS, can([PERMISSIONS.warehouse.opnameRead])).flatMap((g) =>
            g.items.flatMap((i) => [i.url, ...(i.items ?? []).map((s) => s.url)]),
        );
        expect(allowedUrls).toContain("/warehouse/stock-opname");

        expect(isPathActive("/warehouse/stock-opname", "/warehouse")).toBe(false);
        expect(isPathActive("/warehouse/stock-opname", "/warehouse/stock-opname")).toBe(true);
    });
});
