/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";

const authorizeMock = vi.fn();
const appsMock = vi.fn();
vi.mock("@/features/me/sso/sso.service", () => ({
    authorize: (...args: unknown[]) => authorizeMock(...args),
    apps: (...args: unknown[]) => appsMock(...args),
}));

import { useActionSso, useSsoApps } from "@/features/me/sso/use.sso";

const request = {
    client_id: "drp", redirect_uri: "https://drp.example/callback", response_type: "code" as const, scope: "openid",
    state: "s1", nonce: "n1", code_challenge: "a".repeat(43), code_challenge_method: "S256" as const,
};

function setup() {
    // Defaults retry 3 times: the authorize mutation must override them (the code works once).
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: 3, retryDelay: 0 } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, wrapper };
}

beforeEach(() => { authorizeMock.mockReset(); appsMock.mockReset(); });

describe("useActionSso", () => {
    test("authorize returns redirect_to and calls the service once", async () => {
        authorizeMock.mockResolvedValue({ redirect_to: "https://drp.example/callback?code=c&state=s1" });
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionSso(), { wrapper });
        let response: { redirect_to: string } | undefined;
        await act(async () => { response = await result.current.authorize.mutateAsync(request); });

        expect(response?.redirect_to).toBe("https://drp.example/callback?code=c&state=s1");
        expect(authorizeMock.mock.calls).toEqual([[request]]);
    });

    test("authorize never retries a failed call", async () => {
        authorizeMock.mockRejectedValue(new ApiClientError(503, "down", { code: "SSO_UNAVAILABLE" }));
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionSso(), { wrapper });
        await act(async () => { await result.current.authorize.mutateAsync(request).catch(() => undefined); });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

        expect(authorizeMock).toHaveBeenCalledTimes(1);
    });

    test("the redirect with the code does not linger in the mutation cache after reset", async () => {
        authorizeMock.mockResolvedValue({ redirect_to: "https://drp.example/callback?code=SECRETCODE" });
        const { qc, wrapper } = setup();
        const { result } = renderHook(() => useActionSso(), { wrapper });
        await act(async () => { await result.current.authorize.mutateAsync(request); });
        act(() => result.current.authorize.reset());
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

        expect(JSON.stringify(qc.getMutationCache().getAll().map((mutation) => mutation.state.data))).not.toContain("SECRETCODE");
    });
});

describe("useSsoApps", () => {
    test("returns the apps", async () => {
        appsMock.mockResolvedValue([{ code: "drp", name: "DRP", sso_launch_url: "https://drp.example" }]);
        const { wrapper } = setup();
        const { result } = renderHook(() => useSsoApps(), { wrapper });
        await waitFor(() => expect(result.current.apps).toHaveLength(1));
        expect(result.current.isError).toBe(false);
    });

    test("reports an error without throwing", async () => {
        appsMock.mockRejectedValue(new ApiClientError(500, "boom"));
        const { wrapper } = setup();
        const { result } = renderHook(() => useSsoApps(), { wrapper });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.apps).toEqual([]);
    });
});
