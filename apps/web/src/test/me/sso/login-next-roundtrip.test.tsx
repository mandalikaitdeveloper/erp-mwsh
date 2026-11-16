/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter, useSearch } from "@tanstack/react-router";

const loginMock = vi.fn();
vi.mock("@/features/auth/use.auth", () => ({
    useFormAuth: () => ({ login: { mutateAsync: loginMock, isPending: false, error: null } }),
}));

import { LoginForm } from "@/features/auth/components/login-form";

// AC15: the shell guard sends `next: location.href`; the real LoginForm validates it (FS04) and follows it.
const AUTHORIZE = "/me/sso/authorize?client_id=drp&redirect_uri=https%3A%2F%2Fdrp.example%2Fcallback&state=s1&nonce=n1&code_challenge=c&code_challenge_method=S256&response_type=code&scope=openid";

async function loginWithNext(next: string) {
    const root = createRootRoute();
    const login = createRoute({
        getParentRoute: () => root, path: "/login",
        validateSearch: (search: Record<string, unknown>) => ({ next: typeof search.next === "string" ? search.next : undefined }),
        // reason: the test router is not the registered app router, so the search type is not inferred.
        component: () => <LoginForm next={(useSearch({ strict: false }) as { next?: string }).next} />,
    });
    const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <p>home</p> });
    const authorize = createRoute({ getParentRoute: () => root, path: "/me/sso/authorize", component: () => <p>authorize</p> });
    const router = createRouter({
        routeTree: root.addChildren([login, home, authorize]),
        history: createMemoryHistory({ initialEntries: [`/login?next=${encodeURIComponent(next)}`] }),
    });
    render(<RouterProvider router={router} />);
    fireEvent.change(await screen.findByLabelText(/Email Address/i), { target: { value: "b@test.local" } });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: "secret-pass-1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Masuk ke Sistem/ })); });
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/login"));
    return router;
}

beforeEach(() => { loginMock.mockReset(); loginMock.mockResolvedValue({}); });

describe("login next round trip (AC15)", () => {
    test("a login with the authorize URL as next lands on it with the whole query", async () => {
        const router = await loginWithNext(AUTHORIZE);

        expect(router.state.location.pathname).toBe("/me/sso/authorize");
        expect(router.state.location.search).toEqual({
            client_id: "drp", redirect_uri: "https://drp.example/callback", state: "s1", nonce: "n1", code_challenge: "c",
            code_challenge_method: "S256", response_type: "code", scope: "openid",
        });
    });

    test.each(["https://evil.example/x", "//evil.example/x", "/login?next=/me"])("an unsafe next (%s) falls back to /", async (next) => {
        const router = await loginWithNext(next);

        expect(router.state.location.pathname).toBe("/");
    });
});
