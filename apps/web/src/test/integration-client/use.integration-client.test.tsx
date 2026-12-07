/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const listMock = vi.fn();
const createKeyMock = vi.fn();
const revokeKeyMock = vi.fn();
const optionsMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: (...args: unknown[]) => listMock(...args), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(),
    createKey: (...args: unknown[]) => createKeyMock(...args),
    revokeKey: (...args: unknown[]) => revokeKeyMock(...args),
    stockLocationOptions: (...args: unknown[]) => optionsMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { useActionIntegrationClient, useIntegrationClients, useIntegrationStockLocationOptions } from "@/features/integration-client/use.integration-client";

const SECRET = "erp_k7f3a9c2_secretsecretsecretsecretsecretsecretsec";

function setup() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    qc.setQueryData(["integration-client", "detail", "pos"], { code: "pos" });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const setData = vi.spyOn(qc, "setQueryData");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, invalidate, setData, wrapper };
}

beforeEach(() => { listMock.mockReset(); createKeyMock.mockReset(); revokeKeyMock.mockReset(); optionsMock.mockReset(); });

describe("useIntegrationClients", () => {
    test("refetch runs the list request again after a failure and the rows show (BR3, D3 row 8)", async () => {
        const page = { items: [{ code: "pos" }], total: 1, page: 1, take: 25, query: {} };
        listMock.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(page);
        const { wrapper } = setup();
        const { result } = renderHook(() => useIntegrationClients({ page: 1, take: 25 }), { wrapper });

        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.clients).toBeUndefined();

        await act(async () => { await result.current.refetch(); });

        await waitFor(() => expect(result.current.clients).toEqual(page));
        expect(listMock).toHaveBeenCalledTimes(2);
        expect(result.current.isError).toBe(false);
    });
});

describe("useActionIntegrationClient", () => {
    test("createKey invalidates the client but never writes the secret into the query cache", async () => {
        createKeyMock.mockResolvedValue({ key_prefix: "k7f3a9c2", api_key: SECRET });
        const { qc, invalidate, setData, wrapper } = setup();
        setData.mockClear();
        const { result } = renderHook(() => useActionIntegrationClient(), { wrapper });
        let created: { api_key: string } | undefined;
        await act(async () => { created = await result.current.createKey.mutateAsync({ code: "pos", body: { label: "prod" } }); });
        expect(created?.api_key).toBe(SECRET);
        expect(setData).not.toHaveBeenCalled();
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["integration-client"], type: "all" });
        expect(JSON.stringify(qc.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(SECRET);
    });

    test("the secret does not linger in the mutation cache once the dialog resets the mutation", async () => {
        createKeyMock.mockResolvedValue({ key_prefix: "k7f3a9c2", api_key: SECRET });
        const { qc, wrapper } = setup();
        const { result } = renderHook(() => useActionIntegrationClient(), { wrapper });
        await act(async () => { await result.current.createKey.mutateAsync({ code: "pos", body: { label: "prod" } }); });
        act(() => result.current.createKey.reset());
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
        expect(JSON.stringify(qc.getMutationCache().getAll().map((mutation) => mutation.state.data))).not.toContain(SECRET);
    });

    test("revokeKey calls the service with code and prefix", async () => {
        revokeKeyMock.mockResolvedValue({ code: "pos" });
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionIntegrationClient(), { wrapper });
        await act(async () => { await result.current.revokeKey.mutateAsync({ code: "pos", prefix: "k7f3a9c2" }); });
        expect(revokeKeyMock).toHaveBeenCalledWith("pos", "k7f3a9c2");
    });
});

describe("useIntegrationStockLocationOptions", () => {
    test("skipToken while the picker is closed: no request", async () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => useIntegrationStockLocationOptions(null), { wrapper });

        await act(async () => { await Promise.resolve(); });

        expect(optionsMock).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([]);
    });

    test("an open picker reads the options with its params", async () => {
        const item = { code: "MKG", name: "Kemang", assigned_client_code: null };
        optionsMock.mockResolvedValue({ items: [item], total: 1, page: 1, take: 20 });
        const { wrapper } = setup();
        const params = { search: "kem", page: 1, take: 20 };

        const { result } = renderHook(() => useIntegrationStockLocationOptions(params), { wrapper });

        await vi.waitFor(() => expect(result.current.options).toEqual([item]));
        expect(optionsMock.mock.calls).toEqual([[params]]);
    });

    test("a failed request reports isError, and refetch asks again", async () => {
        optionsMock.mockRejectedValueOnce(new Error("Request gagal (500)"));
        optionsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20 });
        const { wrapper } = setup();
        const params = { page: 1, take: 20 };

        const { result } = renderHook(() => useIntegrationStockLocationOptions(params), { wrapper });

        await vi.waitFor(() => expect(result.current.isError).toBe(true));
        expect(result.current.options).toEqual([]);
        await act(async () => { await result.current.refetch(); });
        // TanStack Query notifies observers on its own schedule: wait for the render.
        await vi.waitFor(() => expect(result.current.isError).toBe(false));
        expect(optionsMock).toHaveBeenCalledTimes(2);
    });
});
