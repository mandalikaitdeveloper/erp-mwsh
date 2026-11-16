/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const updateSsoMock = vi.fn();
const createSsoSecretMock = vi.fn();
const revokeSsoSecretMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(),
    createKey: vi.fn(), revokeKey: vi.fn(), stockLocationOptions: vi.fn(),
    updateSso: (...args: unknown[]) => updateSsoMock(...args),
    createSsoSecret: (...args: unknown[]) => createSsoSecretMock(...args),
    revokeSsoSecret: (...args: unknown[]) => revokeSsoSecretMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { useActionIntegrationClient, useFormIntegrationClient } from "@/features/integration-client/use.integration-client";

const SECRET = "erpsso_abcd1234_secretsecretsecretsecretsecretsecretsec";

function setup() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, invalidate, wrapper };
}

beforeEach(() => { updateSsoMock.mockReset(); createSsoSecretMock.mockReset(); revokeSsoSecretMock.mockReset(); });

describe("SSO mutations", () => {
    test("updateSso calls the service and invalidates the client root key", async () => {
        updateSsoMock.mockResolvedValue({ code: "drp" });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormIntegrationClient(), { wrapper });
        const body = { sso_enabled: false, sso_redirect_uris: [] };
        await act(async () => { await result.current.updateSso.mutateAsync({ code: "drp", body }); });

        expect(updateSsoMock.mock.calls).toEqual([["drp", body]]);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["integration-client"], type: "all" });
    });

    test("createSsoSecret keeps the plain secret out of the query cache and the mutation cache after reset", async () => {
        createSsoSecretMock.mockResolvedValue({ client_id: "drp", client_secret: SECRET, secret_prefix: "abcd1234" });
        const { qc, invalidate, wrapper } = setup();
        const { result } = renderHook(() => useActionIntegrationClient(), { wrapper });
        let created: { client_secret: string } | undefined;
        await act(async () => { created = await result.current.createSsoSecret.mutateAsync({ code: "drp", body: { label: "prod" } }); });
        expect(created?.client_secret).toBe(SECRET);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["integration-client"], type: "all" });
        expect(JSON.stringify(qc.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(SECRET);

        act(() => result.current.createSsoSecret.reset());
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
        expect(JSON.stringify(qc.getMutationCache().getAll().map((mutation) => mutation.state.data))).not.toContain(SECRET);
    });

    test("revokeSsoSecret calls the service with code and prefix", async () => {
        revokeSsoSecretMock.mockResolvedValue({ code: "drp" });
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionIntegrationClient(), { wrapper });
        await act(async () => { await result.current.revokeSsoSecret.mutateAsync({ code: "drp", prefix: "abcd1234" }); });
        expect(revokeSsoSecretMock.mock.calls).toEqual([["drp", "abcd1234"]]);
    });
});
