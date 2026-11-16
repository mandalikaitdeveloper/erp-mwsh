/** @vitest-environment jsdom */
import { describe, expect, test } from "vitest";
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";

// AC15: the shell guard sends `next: location.href`; LoginForm calls navigate({ to: next }).
describe("login next round trip", () => {
    test("navigate({ to: next }) keeps the authorize query", async () => {
        const root = createRootRoute();
        const login = createRoute({ getParentRoute: () => root, path: "/login" });
        const authorize = createRoute({ getParentRoute: () => root, path: "/me/sso/authorize" });
        const router = createRouter({
            routeTree: root.addChildren([login, authorize]),
            history: createMemoryHistory({ initialEntries: ["/login"] }),
        });
        await router.load();
        const next: string = "/me/sso/authorize?client_id=drp&redirect_uri=https%3A%2F%2Fdrp.example%2Fcallback&state=s1";
        await router.navigate({ to: next });
        expect(router.state.location.pathname).toBe("/me/sso/authorize");
        expect(router.state.location.search).toEqual({
            client_id: "drp", redirect_uri: "https://drp.example/callback", state: "s1",
        });
    });
});
