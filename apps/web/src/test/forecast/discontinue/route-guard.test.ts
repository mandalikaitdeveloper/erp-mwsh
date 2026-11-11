// @vitest-environment jsdom
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { Route } from "@/app/(application)/forecast/discontinue";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

type BeforeLoadContext = Parameters<NonNullable<typeof Route.options.beforeLoad>>[0];

const makeUser = (permissions: AuthUser["permissions"]): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});

function routeContext(user: AuthUser | null): BeforeLoadContext {
    const store = createStore();
    if (user) store.set(currentUserAtom, user);
    // reason: the guard reads only `context.store`; the rest of the router context is not built here.
    return { context: { store } } as unknown as BeforeLoadContext;
}

describe("Forecast Discontinue route guard (FS01, FQ04)", () => {
    it("allows a holder of forecast:rm:read", () => {
        const context = routeContext(makeUser([PERMISSIONS.forecastRm.read]));

        expect(() => Route.options.beforeLoad?.(context)).not.toThrow();
    });

    it("does not redirect before the user has loaded", () => {
        const context = routeContext(null);

        expect(() => Route.options.beforeLoad?.(context)).not.toThrow();
    });

    it("redirects a user without forecast:rm:read to the dashboard", () => {
        const context = routeContext(makeUser([PERMISSIONS.forecastRm.adjust]));

        try {
            Route.options.beforeLoad?.(context);
            expect.fail("Expected the guard to throw a redirect");
        } catch (error) {
            expect(isRedirect(error)).toBe(true);
            if (isRedirect(error)) expect(error.options.to).toBe("/");
        }
    });
});

describe("Forecast Discontinue route search", () => {
    it("fills the period and the FG tab when the URL has none", () => {
        const validate = Route.options.validateSearch;
        if (typeof validate !== "function") throw new Error("The route has no validateSearch function");

        expect(validate({})).toMatchObject({ tab: "fg", page: 1, take: 20, order: "asc" });
    });
});
