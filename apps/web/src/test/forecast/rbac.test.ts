// @vitest-environment jsdom
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, isValidPermissionKey } from "@erp/shared/rbac/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

const FORECAST_KEYS = [
    PERMISSIONS.forecast.read,
    PERMISSIONS.forecast.run,
    PERMISSIONS.forecast.adjust,
    PERMISSIONS.forecast.finalize,
    PERMISSIONS.forecast.settingsManage,
] as const;

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions: [],
        profile: { first_name: "Mika", last_name: null, photo: null },
        ...overrides,
    };
}

describe("forecast RBAC — registry keys", () => {
    it("exposes every forecast permission leaf in the shared registry", () => {
        expect(PERMISSIONS.forecast.read).toBe("forecast:read");
        expect(PERMISSIONS.forecast.run).toBe("forecast:run");
        expect(PERMISSIONS.forecast.adjust).toBe("forecast:adjust");
        expect(PERMISSIONS.forecast.finalize).toBe("forecast:finalize");
        expect(PERMISSIONS.forecast.settingsManage).toBe("forecast:settings");
    });

    it("every forecast raw key is a valid registered permission", () => {
        for (const key of FORECAST_KEYS) {
            // isValidPermissionKey is the same validator the BE requirePerm uses.
            expect(isValidPermissionKey(key)).toBe(true);
        }
    });
});

describe("forecast RBAC — route beforeLoad guards", () => {
    it("list route allows a holder of forecast:read", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.forecast.read] }));
        expect(() => requirePermission(store, PERMISSIONS.forecast.read)).not.toThrow();
    });

    it("list route redirects a user lacking forecast:read", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [] }));
        expect(() => requirePermission(store, PERMISSIONS.forecast.read)).toThrow();
    });

    it("settings route allows a holder of forecast:settings", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.forecast.settingsManage] }));
        expect(() => requirePermission(store, PERMISSIONS.forecast.settingsManage)).not.toThrow();
    });

    it("settings route redirects a forecast:read-only user", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.forecast.read] }));
        expect(() => requirePermission(store, PERMISSIONS.forecast.settingsManage)).toThrow();
    });

    it("system position bypasses both route guards without the keys", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ is_system: true, permissions: [] }));
        expect(() => requirePermission(store, PERMISSIONS.forecast.read)).not.toThrow();
        expect(() => requirePermission(store, PERMISSIONS.forecast.settingsManage)).not.toThrow();
    });
});
