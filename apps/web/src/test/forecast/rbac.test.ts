// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as ForecastListRoute } from "@/app/(application)/forecast/index";
import { Route as ForecastSettingsRoute } from "@/app/(application)/forecast/settings";
import { Route as ForecastOthersRoute } from "@/app/(application)/forecast/others";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS, isValidPermissionKey } from "@erp/shared/rbac/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

type ListBeforeLoadContext = Parameters<
    NonNullable<typeof ForecastListRoute.options.beforeLoad>
>[0];
type SettingsBeforeLoadContext = Parameters<
    NonNullable<typeof ForecastSettingsRoute.options.beforeLoad>
>[0];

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

function routeContext(user: AuthUser) {
    const store = createStore();
    store.set(currentUserAtom, user);
    return { context: { store } };
}

function expectDashboardRedirect(invokeBeforeLoad: () => unknown): void {
    try {
        invokeBeforeLoad();
        expect.fail("Expected route guard to throw a redirect");
    } catch (error) {
        expect(isRedirect(error)).toBe(true);
        if (!isRedirect(error)) return;
        expect(error.options.to).toBe("/");
    }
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
        const context = routeContext(
            makeUser({ permissions: [PERMISSIONS.forecast.read] }),
        ) as ListBeforeLoadContext;

        expect(() => ForecastListRoute.options.beforeLoad?.(context)).not.toThrow();
    });

    it("list route redirects a user lacking forecast:read", () => {
        const context = routeContext(makeUser({ permissions: [] })) as ListBeforeLoadContext;

        expectDashboardRedirect(() => ForecastListRoute.options.beforeLoad?.(context));
    });

    it("settings route allows a holder of forecast:read", () => {
        const context = routeContext(
            makeUser({ permissions: [PERMISSIONS.forecast.read] }),
        ) as SettingsBeforeLoadContext;

        expect(() => ForecastSettingsRoute.options.beforeLoad?.(context)).not.toThrow();
    });

    it("settings route redirects a settings-only user (no forecast:read)", () => {
        const context = routeContext(
            makeUser({ permissions: [PERMISSIONS.forecast.settingsManage] }),
        ) as SettingsBeforeLoadContext;

        expectDashboardRedirect(() => ForecastSettingsRoute.options.beforeLoad?.(context));
    });

    it("system position bypasses both route guards without the keys", () => {
        const context = routeContext(
            makeUser({ is_system: true, permissions: [] }),
        );

        expect(() =>
            ForecastListRoute.options.beforeLoad?.(context as ListBeforeLoadContext),
        ).not.toThrow();
        expect(() =>
            ForecastSettingsRoute.options.beforeLoad?.(context as SettingsBeforeLoadContext),
        ).not.toThrow();
    });
});

type OthersBeforeLoadContext = Parameters<
    NonNullable<typeof ForecastOthersRoute.options.beforeLoad>
>[0];

describe("forecast RBAC — Forecast Others route guard", () => {
    it("allows a holder of forecast:rm:read", () => {
        const context = routeContext(
            makeUser({ permissions: [PERMISSIONS.forecastRm.read] }),
        ) as OthersBeforeLoadContext;

        expect(() => ForecastOthersRoute.options.beforeLoad?.(context)).not.toThrow();
    });

    it("redirects a user lacking forecast:rm:read", () => {
        const context = routeContext(makeUser({ permissions: [] })) as OthersBeforeLoadContext;

        expectDashboardRedirect(() => ForecastOthersRoute.options.beforeLoad?.(context));
    });

    it("guards on a key that is registered in the shared catalog", () => {
        expect(PERMISSIONS.forecastRm.read).toBe("forecast:rm:read");
        expect(isValidPermissionKey(PERMISSIONS.forecastRm.read)).toBe(true);
    });
});
