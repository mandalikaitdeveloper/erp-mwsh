// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route as ProdevListRoute } from "@/app/(application)/prodev/index";
import { Route as ProdevDetailRoute } from "@/app/(application)/prodev/$id";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

type ListContext = Parameters<NonNullable<typeof ProdevListRoute.options.beforeLoad>>[0];
type DetailContext = Parameters<NonNullable<typeof ProdevDetailRoute.options.beforeLoad>>[0];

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

describe("prodev route guards", () => {
    it("registers the three Prodev keys", () => {
        expect(PERMISSIONS.prodev.read).toBe("prodev:read");
        expect(PERMISSIONS.prodev.manage).toBe("prodev:manage");
        expect(PERMISSIONS.prodev.finish).toBe("prodev:finish");
    });

    it("list route allows a holder of prodev:read", () => {
        const context = routeContext(makeUser({ permissions: [PERMISSIONS.prodev.read] })) as ListContext;

        expect(() => ProdevListRoute.options.beforeLoad?.(context)).not.toThrow();
    });

    it("list route redirects a user without prodev:read, even with manage or finish", () => {
        for (const permissions of [[], [PERMISSIONS.prodev.manage], [PERMISSIONS.prodev.finish]]) {
            const context = routeContext(makeUser({ permissions })) as ListContext;

            expectDashboardRedirect(() => ProdevListRoute.options.beforeLoad?.(context));
        }
    });

    it("detail route allows prodev:read and redirects without it", () => {
        const allowed = routeContext(makeUser({ permissions: [PERMISSIONS.prodev.read] })) as DetailContext;
        const denied = routeContext(makeUser({ permissions: [PERMISSIONS.forecast.read] })) as DetailContext;

        expect(() => ProdevDetailRoute.options.beforeLoad?.(allowed)).not.toThrow();
        expectDashboardRedirect(() => ProdevDetailRoute.options.beforeLoad?.(denied));
    });
});
