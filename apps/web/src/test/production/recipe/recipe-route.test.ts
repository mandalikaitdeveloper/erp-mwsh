/** @vitest-environment jsdom */
import { createStore } from "jotai";
import { isRedirect } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as ListRoute } from "@/app/(application)/production/recipe/index";
import { Route as ImportRoute } from "@/app/(application)/production/recipe/import";
import { Route as MaterialRoute } from "@/app/(application)/production/recipe/materials/$item_id";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

type Store = ReturnType<typeof createStore>;
type GuardArgs = { context: { store: Store }; search: Record<string, unknown>; params: Record<string, string> };

// reason: each route types its own beforeLoad; the guard reads only `context.store`, `search`, and `params`.
function guardOf(route: { options: { beforeLoad?: unknown } }): (args: GuardArgs) => void {
    const guard = route.options.beforeLoad;
    if (typeof guard !== "function") throw new Error("The route has no beforeLoad guard");
    return guard as (args: GuardArgs) => void;
}

function argsFor(user: AuthUser | null, search: Record<string, unknown> = {}): GuardArgs {
    const store = createStore();
    if (user) store.set(currentUserAtom, user);
    return { context: { store }, search, params: { item_id: "item-1" } };
}

const makeUser = (permissions: AuthUser["permissions"]): AuthUser => ({
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Mika", last_name: null, photo: null },
});

// Returns the redirect options when the guard redirects, or `null` when it passes.
function redirectOf(run: () => void): { to?: string; search?: unknown; replace?: boolean } | null {
    try {
        run();
    } catch (error) {
        if (isRedirect(error)) return error.options;
        throw error;
    }
    return null;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T03:00:00Z"));
});

afterEach(() => {
    vi.useRealTimers();
});

describe("Production recipe list route guard (BR12, AC14, FS01)", () => {
    it("allows a holder of production:recipe:read", () => {
        expect(redirectOf(() => guardOf(ListRoute)(argsFor(makeUser([PERMISSIONS.production.recipeRead]), { start_month: 11, start_year: 2026, horizon: 4 })))).toBeNull();
    });

    it("does not redirect before the user has loaded", () => {
        expect(redirectOf(() => guardOf(ListRoute)(argsFor(null, { start_month: 11, start_year: 2026, horizon: 4 })))).toBeNull();
    });

    it("redirects a user without production:recipe:read to the dashboard", () => {
        expect(redirectOf(() => guardOf(ListRoute)(argsFor(makeUser([PERMISSIONS.forecast.read])))))
            .toMatchObject({ to: "/" });
    });

    it("does not treat the old forecast:recipe:read key as the new production key (BR12)", () => {
        expect(redirectOf(() => guardOf(ListRoute)(argsFor(makeUser([PERMISSIONS.forecastRecipe.read])))))
            .toMatchObject({ to: "/" });
    });
});

describe("Production recipe list route search (BR13, FD04)", () => {
    const validate = (search: Record<string, unknown>) => {
        const fn = ListRoute.options.validateSearch;
        if (typeof fn !== "function") throw new Error("The route has no validateSearch function");
        // reason: validateSearch is typed with the router's search input; the test passes raw URL values.
        return (fn as (input: Record<string, unknown>) => Record<string, unknown>)(search);
    };

    it("fills the defaults when the URL has no params", () => {
        expect(validate({})).toMatchObject({ tab: "recipes", recipes_sortBy: "updated_at", recipes_sortOrder: "desc" });
    });

    it("never keeps the page in the URL (BR13)", () => {
        expect(validate({ page: "3", take: "50" })).not.toHaveProperty("page");
    });

    it("falls back to the recipes tab for an unknown tab value", () => {
        expect(validate({ tab: "bogus" })).toMatchObject({ tab: "recipes" });
        expect(validate({ tab: "missing" })).toMatchObject({ tab: "missing" });
    });

    it("adds the period to the URL when it is missing (current month, horizon 4)", () => {
        const redirect = redirectOf(() => guardOf(ListRoute)(argsFor(makeUser([PERMISSIONS.production.recipeRead]), {})));
        expect(redirect).toMatchObject({ to: "/production/recipe", replace: true });
        expect(redirect?.search).toMatchObject({ start_month: 11, start_year: 2026, horizon: 4 });
    });
});

describe("Production recipe import route guard (BR12, AC24)", () => {
    it("allows a holder of production:recipe:write", () => {
        expect(redirectOf(() => guardOf(ImportRoute)(argsFor(makeUser([PERMISSIONS.production.recipeWrite]))))).toBeNull();
    });

    it("redirects a holder of production:recipe:read only", () => {
        expect(redirectOf(() => guardOf(ImportRoute)(argsFor(makeUser([PERMISSIONS.production.recipeRead])))))
            .toMatchObject({ to: "/" });
    });

    it("does not redirect before the user has loaded", () => {
        expect(redirectOf(() => guardOf(ImportRoute)(argsFor(null)))).toBeNull();
    });
});

describe("Production recipe material route guard (AC62, FS01)", () => {
    it("allows a holder of production:recipe:read", () => {
        expect(redirectOf(() => guardOf(MaterialRoute)(argsFor(makeUser([PERMISSIONS.production.recipeRead]))))).toBeNull();
    });

    it("redirects a user without production:recipe:read to the dashboard", () => {
        expect(redirectOf(() => guardOf(MaterialRoute)(argsFor(makeUser([PERMISSIONS.forecast.read])))))
            .toMatchObject({ to: "/" });
    });
});
